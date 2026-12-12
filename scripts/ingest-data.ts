import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const GITHUB_REPO = "snehasishroy/leetcode-companywise-interview-questions";
const RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_REPO}/master`;

const PRIORITY_COMPANIES = [
  "google",
  "amazon",
  "microsoft",
  "meta",
  "apple",
  "netflix",
  "uber",
  "adobe",
  "bloomberg",
  "goldman-sachs",
  "oracle",
  "salesforce",
  "nvidia",
  "atlassian",
  "stripe",
  "linkedin",
  "tiktok",
  "paypal",
  "airbnb",
  "bytedance",
];

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatCompanyName(fileName: string): string {
  const base = fileName.replace(/\.csv$/i, "").replace(/_/g, " ");
  return base
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function parsePercentage(value: string | undefined): number {
  if (!value) return 0;
  const num = Number.parseFloat(value.replace(/%/g, "").trim());
  return Number.isFinite(num) ? num : 0;
}

async function discoverCompanyCsvUrls(): Promise<{ company: string; url: string }[]> {
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/contents`, {
      headers: { "User-Agent": "codementor-ai-ingestor" },
    });
    if (res.ok) {
      const items = (await res.json()) as { name: string; type: string }[];
      const dirs = new Set(
        items.filter((item) => item.type === "dir" && !item.name.startsWith(".")).map((d) => d.name)
      );

      // Prioritize major tech companies, then fill up to 25 companies
      const selected: string[] = [];
      for (const c of PRIORITY_COMPANIES) {
        if (dirs.has(c)) selected.push(c);
      }
      for (const d of dirs) {
        if (selected.length >= 25) break;
        if (!selected.includes(d)) selected.push(d);
      }

      if (selected.length > 0) {
        return selected.map((dirName) => ({
          company: formatCompanyName(dirName),
          url: `${RAW_BASE}/${encodeURIComponent(dirName)}/all.csv`,
        }));
      }
    }
  } catch (err) {
    console.warn("GitHub API discovery failed, using curated company list:", err);
  }

  return PRIORITY_COMPANIES.map((slug) => ({
    company: formatCompanyName(slug),
    url: `${RAW_BASE}/${slug}/all.csv`,
  }));
}

async function ingestCompanyProblems() {
  console.log("Fetching company-wise LeetCode CSVs from GitHub...");
  const sources = await discoverCompanyCsvUrls();
  let totalLinks = 0;
  const problemCache = new Map<string, number>();

  // Preload existing problems into cache
  const existing = await prisma.problem.findMany({ select: { id: true, slug: true } });
  for (const p of existing) {
    problemCache.set(p.slug, p.id);
  }

  for (const { company, url } of sources) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "codementor-ai-ingestor" },
      });
      if (!res.ok) {
        console.warn(`Skipping ${company} (${res.status})`);
        continue;
      }

      const text = await res.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) continue;

      const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
      const idIdx = header.findIndex((h) => h === "id" || h.includes("id"));
      const urlIdx = header.findIndex((h) => h.includes("url") || h.includes("link"));
      const titleIdx = header.findIndex((h) => h.includes("title") || h.includes("name"));
      const diffIdx = header.findIndex((h) => h.includes("difficulty"));
      const accIdx = header.findIndex((h) => h.includes("acceptance"));
      const freqIdx = header.findIndex((h) => h.includes("frequency"));

      // Take top 60 most frequent problems per company so DB stays fast & rich
      const dataLines = lines.slice(1, 61);
      for (const line of dataLines) {
        const cols = parseCsvLine(line);
        const title = cols[titleIdx >= 0 ? titleIdx : 2]?.trim();
        const problemUrl = cols[urlIdx >= 0 ? urlIdx : 1]?.trim();
        if (!title || !problemUrl) continue;

        const leetcodeIdRaw = cols[idIdx >= 0 ? idIdx : 0];
        const leetcodeId = Number.parseInt(leetcodeIdRaw, 10);
        const difficultyRaw = cols[diffIdx >= 0 ? diffIdx : 3]?.trim() || "Medium";
        const difficulty = ["Easy", "Medium", "Hard"].includes(difficultyRaw)
          ? difficultyRaw
          : "Medium";
        const acceptance = parsePercentage(cols[accIdx >= 0 ? accIdx : 4]);
        const frequency = parsePercentage(cols[freqIdx >= 0 ? freqIdx : 5]);

        const urlMatch = problemUrl.match(/problems\/([^/]+)/);
        const slug = urlMatch?.[1] || slugify(title);

        let problemId = problemCache.get(slug);
        if (!problemId) {
          const created = await prisma.problem.upsert({
            where: { slug },
            update: {
              maxFrequency: frequency,
            },
            create: {
              leetcodeId: Number.isFinite(leetcodeId) ? leetcodeId : null,
              slug,
              title,
              difficulty,
              url: problemUrl,
              acceptance,
              maxFrequency: frequency,
            },
          });
          problemId = created.id;
          problemCache.set(slug, problemId);
        } else if (frequency > 0) {
          await prisma.problem.update({
            where: { id: problemId },
            data: { maxFrequency: { set: frequency } },
          });
        }

        await prisma.companyProblem.upsert({
          where: {
            company_problemId: {
              company,
              problemId,
            },
          },
          update: { frequency },
          create: {
            company,
            problemId,
            frequency,
          },
        });
        totalLinks++;
      }

      console.log(`Ingested ${company} (${dataLines.length} rows)`);
    } catch (err) {
      console.warn(`Error ingesting ${company}:`, err);
    }
  }

  console.log(
    `Coding problems ingestion complete: ${problemCache.size} unique problems, ${totalLinks} company mappings.`
  );
}

interface SeedAptitudeItem {
  category: string;
  difficulty: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const APTITUDE_QUESTIONS: SeedAptitudeItem[] = [
  // Quantitative (8)
  {
    category: "Quantitative",
    difficulty: "Easy",
    question: "A train 150 m long passes a pole in 15 seconds. What is its speed in km/hr?",
    options: ["32 km/hr", "36 km/hr", "40 km/hr", "45 km/hr"],
    correctIndex: 1,
    explanation: "Speed = 150 / 15 = 10 m/s. Multiply by 18/5 to convert to km/hr: 10 * 18/5 = 36 km/hr.",
  },
  {
    category: "Quantitative",
    difficulty: "Medium",
    question: "If a shopkeeper sells an item for $540 at a 10% loss, at what price must he sell it to gain 20%?",
    options: ["$680", "$700", "$720", "$750"],
    correctIndex: 2,
    explanation: "CP = 540 / 0.9 = $600. For 20% gain, SP = 600 * 1.2 = $720.",
  },
  {
    category: "Quantitative",
    difficulty: "Medium",
    question: "Pipe A can fill a tank in 12 hours and Pipe B can empty it in 18 hours. If both are opened together, in how many hours will the tank be full?",
    options: ["24 hours", "30 hours", "36 hours", "42 hours"],
    correctIndex: 2,
    explanation: "Net rate = 1/12 - 1/18 = (3 - 2)/36 = 1/36 per hour, so 36 hours.",
  },
  {
    category: "Quantitative",
    difficulty: "Easy",
    question: "The ratio of two numbers is 3:5 and their LCM is 225. What is the smaller number?",
    options: ["30", "45", "60", "75"],
    correctIndex: 1,
    explanation: "Let numbers be 3x and 5x. LCM = 15x = 225 -> x = 15. Smaller number = 3 * 15 = 45.",
  },
  {
    category: "Quantitative",
    difficulty: "Hard",
    question: "In how many ways can the letters of the word 'LEADER' be arranged?",
    options: ["180", "360", "720", "120"],
    correctIndex: 1,
    explanation: "6 letters with 'E' repeated twice: 6! / 2! = 720 / 2 = 360.",
  },
  {
    category: "Quantitative",
    difficulty: "Medium",
    question: "Two dice are thrown simultaneously. What is the probability of getting a sum of 7?",
    options: ["1/12", "1/9", "1/6", "5/36"],
    correctIndex: 2,
    explanation: "Favorable outcomes: (1,6),(2,5),(3,4),(4,3),(5,2),(6,1) = 6 out of 36 = 1/6.",
  },
  {
    category: "Quantitative",
    difficulty: "Medium",
    question: "What is the compound interest on $10,000 at 10% per annum for 2 years compounded annually?",
    options: ["$2,000", "$2,100", "$2,200", "$2,500"],
    correctIndex: 1,
    explanation: "Amount = 10000 * (1.1)^2 = $12,100. CI = 12,100 - 10,000 = $2,100.",
  },
  {
    category: "Quantitative",
    difficulty: "Hard",
    question: "A and B together can finish a job in 12 days, B and C in 15 days, C and A in 20 days. How many days will A alone take?",
    options: ["20 days", "24 days", "30 days", "40 days"],
    correctIndex: 2,
    explanation: "2(A+B+C) = 1/12 + 1/15 + 1/20 = 12/60 = 1/5 -> A+B+C = 1/10. A = 1/10 - 1/15 = 1/30 -> 30 days.",
  },

  // Logical Reasoning (7)
  {
    category: "Logical Reasoning",
    difficulty: "Easy",
    question: "Find the next number in the series: 2, 6, 12, 20, 30, ?",
    options: ["38", "40", "42", "44"],
    correctIndex: 2,
    explanation: "Differences are +4, +6, +8, +10, so next is +12 -> 30 + 12 = 42.",
  },
  {
    category: "Logical Reasoning",
    difficulty: "Medium",
    question: "If 'CODING' is coded as 'DPEJOH', how is 'SYSTEM' coded?",
    options: ["TZTUFN", "TZTUEN", "SZTUFN", "TZSUFN"],
    correctIndex: 0,
    explanation: "Each letter is shifted forward by +1 in the alphabet: S->T, Y->Z, S->T, T->U, E->F, M->N.",
  },
  {
    category: "Logical Reasoning",
    difficulty: "Medium",
    question: "Pointing to a photograph, Maya said, 'He is the son of the only daughter of my grandfather.' How is the person related to Maya?",
    options: ["Father", "Brother", "Uncle", "Cousin"],
    correctIndex: 1,
    explanation: "Only daughter of Maya's grandfather = Maya's mother (assuming no aunts). Her son = Maya's brother.",
  },
  {
    category: "Logical Reasoning",
    difficulty: "Hard",
    question: "Statements: All servers are nodes. Some nodes are clusters. Conclusions: I. Some servers are clusters. II. All clusters are nodes.",
    options: ["Only I follows", "Only II follows", "Both follow", "Neither follows"],
    correctIndex: 3,
    explanation: "Neither conclusion is guaranteed by Venn diagrams: servers and clusters may not overlap, and only some nodes are clusters.",
  },
  {
    category: "Logical Reasoning",
    difficulty: "Easy",
    question: "Find the odd one out: 27, 64, 125, 144, 216",
    options: ["27", "64", "144", "216"],
    correctIndex: 2,
    explanation: "27 (3^3), 64 (4^3), 125 (5^3), 216 (6^3) are perfect cubes; 144 is 12^2 (a square, not a cube).",
  },
  {
    category: "Logical Reasoning",
    difficulty: "Medium",
    question: "A person walks 5 km North, turns Right and walks 3 km, turns Right and walks 5 km. How far is he from the starting point?",
    options: ["3 km", "5 km", "8 km", "13 km"],
    correctIndex: 0,
    explanation: "Walking 5 km North, 3 km East, then 5 km South leaves him 3 km East of the start.",
  },
  {
    category: "Logical Reasoning",
    difficulty: "Hard",
    question: "At 3:40, what is the acute angle between the hour hand and the minute hand of a clock?",
    options: ["120°", "130°", "135°", "140°"],
    correctIndex: 1,
    explanation: "Angle = |30*H - 5.5*M| = |30*3 - 5.5*40| = |90 - 220| = 130°.",
  },

  // Verbal (6)
  {
    category: "Verbal",
    difficulty: "Easy",
    question: "Choose the synonym for 'EPHEMERAL':",
    options: ["Permanent", "Transient", "Robust", "Ancient"],
    correctIndex: 1,
    explanation: "Ephemeral means lasting for a very short time, which matches 'transient'.",
  },
  {
    category: "Verbal",
    difficulty: "Medium",
    question: "Choose the antonym for 'MITIGATE':",
    options: ["Alleviate", "Aggravate", "Soothe", "Diminish"],
    correctIndex: 1,
    explanation: "Mitigate means to make less severe; aggravate means to make worse.",
  },
  {
    category: "Verbal",
    difficulty: "Medium",
    question: "Identify the grammatically correct sentence:",
    options: [
      "Neither the manager nor the developers was aware of the bug.",
      "Neither the manager nor the developers were aware of the bug.",
      "Neither the manager or the developers were aware of the bug.",
      "Neither the manager nor the developers is aware of the bug.",
    ],
    correctIndex: 1,
    explanation: "With 'neither...nor', the verb agrees with the nearer subject ('developers', plural -> 'were').",
  },
  {
    category: "Verbal",
    difficulty: "Easy",
    question: "Fill in the blank: The microservices architecture was designed to be resilient _____ sudden traffic spikes.",
    options: ["with", "to", "for", "at"],
    correctIndex: 1,
    explanation: "The standard preposition paired with 'resilient' is 'to' (resilient to).",
  },
  {
    category: "Verbal",
    difficulty: "Hard",
    question: "Choose the word that best completes the analogy: ALGORITHM : EFFICIENCY :: ARCHITECTURE : ?",
    options: ["Syntax", "Scalability", "Compiler", "Variable"],
    correctIndex: 1,
    explanation: "Algorithms are primarily evaluated for efficiency; system architecture is evaluated for scalability.",
  },
  {
    category: "Verbal",
    difficulty: "Medium",
    question: "Select the best meaning of the idiom 'To cut corners':",
    options: [
      "To optimize an algorithm",
      "To do something cheaply or carelessly to save time/money",
      "To refactor legacy code",
      "To finish ahead of schedule with high quality",
    ],
    correctIndex: 1,
    explanation: "'Cut corners' means skipping steps or lowering quality to save time or cost.",
  },

  // DBMS (7)
  {
    category: "DBMS",
    difficulty: "Easy",
    question: "Which property of ACID transactions ensures that either all operations complete or none are applied?",
    options: ["Consistency", "Isolation", "Atomicity", "Durability"],
    correctIndex: 2,
    explanation: "Atomicity guarantees an all-or-nothing execution of a transaction.",
  },
  {
    category: "DBMS",
    difficulty: "Medium",
    question: "A table is in 3NF if it is in 2NF and has no:",
    options: [
      "Partial dependencies",
      "Transitive dependencies",
      "Multivalued dependencies",
      "Join dependencies",
    ],
    correctIndex: 1,
    explanation: "3NF eliminates transitive dependencies of non-prime attributes on candidate keys.",
  },
  {
    category: "DBMS",
    difficulty: "Medium",
    question: "Which data structure is most commonly used by relational databases for default B-Tree indexes?",
    options: ["Binary Search Tree", "B+ Tree", "Hash Table", "Trie"],
    correctIndex: 1,
    explanation: "B+ Trees store all data pointers in leaf nodes linked sequentially, making range queries fast.",
  },
  {
    category: "DBMS",
    difficulty: "Hard",
    question: "Which isolation level prevents Dirty Reads and Non-Repeatable Reads, but still allows Phantom Reads?",
    options: ["Read Uncommitted", "Read Committed", "Repeatable Read", "Serializable"],
    correctIndex: 2,
    explanation: "In standard SQL, Repeatable Read prevents dirty and non-repeatable reads, while Serializable prevents phantom reads.",
  },
  {
    category: "DBMS",
    difficulty: "Easy",
    question: "What does a Foreign Key enforce between two tables?",
    options: ["Entity Integrity", "Referential Integrity", "Domain Integrity", "Semantic Integrity"],
    correctIndex: 1,
    explanation: "Foreign keys maintain referential integrity by ensuring referenced rows exist.",
  },
  {
    category: "DBMS",
    difficulty: "Medium",
    question: "In the CAP theorem, when a network partition occurs, a distributed database must choose between:",
    options: [
      "Consistency and Availability",
      "Atomicity and Durability",
      "Latency and Throughput",
      "Replication and Sharding",
    ],
    correctIndex: 0,
    explanation: "CAP states that under Partition tolerance (P), a system must trade off Consistency (C) vs Availability (A).",
  },
  {
    category: "DBMS",
    difficulty: "Hard",
    question: "Which concurrency control protocol uses timestamps and aborts transactions that violate serializability order without locking?",
    options: [
      "Two-Phase Locking (2PL)",
      "Optimistic / Timestamp Ordering",
      "Strict 2PL",
      "Deadlock Prevention",
    ],
    correctIndex: 1,
    explanation: "Timestamp ordering assigns monotonic timestamps to transactions to order conflicting operations without locks.",
  },

  // OS (7)
  {
    category: "OS",
    difficulty: "Easy",
    question: "Which of the following is NOT one of the four Coffman conditions for deadlock?",
    options: ["Mutual Exclusion", "Hold and Wait", "Preemption", "Circular Wait"],
    correctIndex: 2,
    explanation: "The four conditions are Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait.",
  },
  {
    category: "OS",
    difficulty: "Medium",
    question: "Which CPU scheduling algorithm can suffer from the 'Convoy Effect'?",
    options: ["Round Robin", "First-Come, First-Served (FCFS)", "Shortest Remaining Time First", "Multilevel Queue"],
    correctIndex: 1,
    explanation: "In FCFS, short CPU bursts get stuck waiting behind one long CPU-bound process (the convoy effect).",
  },
  {
    category: "OS",
    difficulty: "Medium",
    question: "What is 'Thrashing' in an operating system?",
    options: [
      "Excessive CPU context switching",
      "Spending more time paging/swapping than executing instructions",
      "Memory leak in kernel space",
      "Disk fragmentation",
    ],
    correctIndex: 1,
    explanation: "Thrashing occurs when the working set exceeds physical RAM, causing constant page faults.",
  },
  {
    category: "OS",
    difficulty: "Easy",
    question: "Which memory structure is shared among threads of the same process?",
    options: ["Stack", "Registers", "Heap", "Program Counter"],
    correctIndex: 2,
    explanation: "Threads share the process's code, data, and heap, while each thread has its own stack, registers, and PC.",
  },
  {
    category: "OS",
    difficulty: "Hard",
    question: "What hardware component caches recent virtual-to-physical page translations?",
    options: ["MMU", "TLB (Translation Lookaside Buffer)", "L1 Instruction Cache", "DMA Controller"],
    correctIndex: 1,
    explanation: "The TLB is a fast associative cache inside the MMU that stores recent page table mappings.",
  },
  {
    category: "OS",
    difficulty: "Medium",
    question: "Belady's Anomaly is observed in which page replacement algorithm?",
    options: ["LRU", "Optimal", "FIFO", "LFU"],
    correctIndex: 2,
    explanation: "In FIFO, increasing the number of page frames can counter-intuitively increase page faults (Belady's Anomaly).",
  },
  {
    category: "OS",
    difficulty: "Medium",
    question: "What is the primary difference between a mutex and a binary semaphore?",
    options: [
      "Mutex has ownership; only the locking thread can unlock it",
      "Semaphore cannot be used across processes",
      "Mutex allows multiple threads simultaneously",
      "There is no difference",
    ],
    correctIndex: 0,
    explanation: "A mutex has strict ownership semantics (lock/unlock by the same thread), whereas a semaphore is a signaling mechanism.",
  },

  // CN (7)
  {
    category: "CN",
    difficulty: "Easy",
    question: "Which layer of the OSI model is responsible for end-to-end reliable delivery and flow control (e.g., TCP)?",
    options: ["Network Layer", "Transport Layer", "Session Layer", "Data Link Layer"],
    correctIndex: 1,
    explanation: "Layer 4 (Transport Layer) handles TCP/UDP, segmentation, flow control, and reliability.",
  },
  {
    category: "CN",
    difficulty: "Medium",
    question: "What is the sequence of packets in a TCP Three-Way Handshake?",
    options: ["SYN -> ACK -> SYN-ACK", "SYN -> SYN-ACK -> ACK", "ACK -> SYN -> FIN", "SYN -> FIN -> ACK"],
    correctIndex: 1,
    explanation: "Client sends SYN, server replies SYN-ACK, client confirms with ACK.",
  },
  {
    category: "CN",
    difficulty: "Easy",
    question: "Which protocol translates a domain name (e.g., example.com) into an IP address?",
    options: ["ARP", "DHCP", "DNS", "ICMP"],
    correctIndex: 2,
    explanation: "DNS resolves human-readable hostnames to IP addresses; ARP resolves IP to MAC.",
  },
  {
    category: "CN",
    difficulty: "Medium",
    question: "How many usable host IP addresses are available in a /26 IPv4 subnet?",
    options: ["30", "62", "64", "126"],
    correctIndex: 1,
    explanation: "32 - 26 = 6 host bits -> 2^6 - 2 = 64 - 2 = 62 usable host addresses.",
  },
  {
    category: "CN",
    difficulty: "Hard",
    question: "Why does HTTP/2 solve head-of-line blocking at the application layer, yet still experience it at the transport layer?",
    options: [
      "HTTP/2 uses UDP",
      "HTTP/2 multiplexes streams over a single TCP connection",
      "HTTP/2 disables TLS",
      "HTTP/2 sends uncompressed headers",
    ],
    correctIndex: 1,
    explanation: "Packet loss on the single underlying TCP connection stalls all multiplexed HTTP/2 streams (solved by QUIC/HTTP/3).",
  },
  {
    category: "CN",
    difficulty: "Medium",
    question: "Which HTTP status code indicates that the client must authenticate to get the requested response?",
    options: ["400", "401", "403", "404"],
    correctIndex: 1,
    explanation: "401 Unauthorized means missing/invalid authentication; 403 Forbidden means authenticated but lacks permission.",
  },
  {
    category: "CN",
    difficulty: "Medium",
    question: "Which protocol is used by the `ping` utility to test network reachability?",
    options: ["TCP", "UDP", "ICMP", "BGP"],
    correctIndex: 2,
    explanation: "Ping sends ICMP Echo Request and listens for ICMP Echo Reply packets.",
  },

  // OOPs (7)
  {
    category: "OOPs",
    difficulty: "Easy",
    question: "Which OOP concept allows a subclass to provide a specific implementation of a method already defined in its parent class?",
    options: ["Method Overloading", "Method Overriding", "Encapsulation", "Abstraction"],
    correctIndex: 1,
    explanation: "Method overriding (runtime polymorphism) redefines a parent class method in a subclass.",
  },
  {
    category: "OOPs",
    difficulty: "Medium",
    question: "In SOLID principles, what does the 'L' (Liskov Substitution Principle) state?",
    options: [
      "Classes should be open for extension, closed for modification",
      "Subtypes must be substitutable for their base types without altering correctness",
      "Depend on abstractions, not concretions",
      "A class should have only one reason to change",
    ],
    correctIndex: 1,
    explanation: "LSP requires derived classes to honor the contracts/invariants of their base classes.",
  },
  {
    category: "OOPs",
    difficulty: "Medium",
    question: "In C++, why should a base class destructor be declared `virtual` when using polymorphism?",
    options: [
      "To speed up object allocation",
      "To ensure the derived class destructor runs when deleting via a base pointer",
      "To prevent inheritance",
      "To allow multiple constructors",
    ],
    correctIndex: 1,
    explanation: "Without a virtual destructor, `delete basePtr` invokes only the base destructor, leaking derived resources.",
  },
  {
    category: "OOPs",
    difficulty: "Easy",
    question: "Which relationship best describes 'Car HAS-A Engine'?",
    options: ["Inheritance", "Composition / Aggregation", "Polymorphism", "Generalization"],
    correctIndex: 1,
    explanation: "HAS-A denotes composition/aggregation, whereas IS-A denotes inheritance.",
  },
  {
    category: "OOPs",
    difficulty: "Hard",
    question: "How does C++ resolve the 'Diamond Problem' in multiple inheritance?",
    options: [
      "Using static methods",
      "Using virtual inheritance (`virtual public Base`)",
      "Using friend functions",
      "Using inline constructors",
    ],
    correctIndex: 1,
    explanation: "Virtual inheritance ensures only a single shared instance of the common base class subobject exists.",
  },
  {
    category: "OOPs",
    difficulty: "Medium",
    question: "Which design pattern ensures a class has only one instance and provides a global point of access to it?",
    options: ["Factory", "Observer", "Singleton", "Adapter"],
    correctIndex: 2,
    explanation: "The Singleton pattern restricts instantiation to a single shared instance.",
  },
  {
    category: "OOPs",
    difficulty: "Medium",
    question: "What is the key difference between an abstract class and an interface (in Java/C#)?",
    options: [
      "An abstract class can have state (instance fields) and constructors; a class can implement multiple interfaces",
      "Interfaces can have private constructors",
      "Abstract classes cannot have concrete methods",
      "Interfaces support multiple inheritance of state",
    ],
    correctIndex: 0,
    explanation: "Abstract classes hold state and constructors (single inheritance), while interfaces define contracts (multiple implementation).",
  },

  // SQL (7)
  {
    category: "SQL",
    difficulty: "Easy",
    question: "Which SQL clause is used to filter groups created by `GROUP BY`?",
    options: ["WHERE", "HAVING", "ORDER BY", "DISTINCT"],
    correctIndex: 1,
    explanation: "`WHERE` filters rows before grouping; `HAVING` filters aggregated groups after `GROUP BY`.",
  },
  {
    category: "SQL",
    difficulty: "Medium",
    question: "What is the execution order of a SQL `SELECT` query?",
    options: [
      "SELECT -> FROM -> WHERE -> GROUP BY -> HAVING -> ORDER BY",
      "FROM -> WHERE -> GROUP BY -> HAVING -> SELECT -> ORDER BY",
      "FROM -> SELECT -> WHERE -> GROUP BY -> ORDER BY -> HAVING",
      "WHERE -> FROM -> GROUP BY -> SELECT -> HAVING -> ORDER BY",
    ],
    correctIndex: 1,
    explanation: "SQL logically evaluates FROM/JOIN, then WHERE, GROUP BY, HAVING, SELECT, and finally ORDER BY/LIMIT.",
  },
  {
    category: "SQL",
    difficulty: "Medium",
    question: "Which window function assigns consecutive ranks without gaps when ties occur?",
    options: ["RANK()", "DENSE_RANK()", "ROW_NUMBER()", "NTILE()"],
    correctIndex: 1,
    explanation: "If two rows tie for 1st, `RANK()` gives 1,1,3 while `DENSE_RANK()` gives 1,1,2.",
  },
  {
    category: "SQL",
    difficulty: "Easy",
    question: "Which `JOIN` returns all rows from the left table and matched rows from the right table (or NULL if no match)?",
    options: ["INNER JOIN", "LEFT JOIN", "RIGHT JOIN", "CROSS JOIN"],
    correctIndex: 1,
    explanation: "LEFT JOIN preserves every row from the left table.",
  },
  {
    category: "SQL",
    difficulty: "Hard",
    question: "What is the difference between `UNION` and `UNION ALL`?",
    options: [
      "UNION removes duplicates (requires sort/hash); UNION ALL keeps all rows",
      "UNION ALL removes duplicates",
      "UNION can combine different column counts",
      "UNION ALL sorts the output automatically",
    ],
    correctIndex: 0,
    explanation: "`UNION` deduplicates combined result sets; `UNION ALL` concatenates them directly and is faster.",
  },
  {
    category: "SQL",
    difficulty: "Medium",
    question: "Which command removes all rows from a table quickly without logging individual row deletions?",
    options: ["DELETE", "DROP", "TRUNCATE", "PURGE"],
    correctIndex: 2,
    explanation: "`TRUNCATE` deallocates table data pages with minimal logging and cannot have a WHERE clause.",
  },
  {
    category: "SQL",
    difficulty: "Hard",
    question: "How do you find the 2nd highest distinct salary from an `Employees` table?",
    options: [
      "SELECT MAX(salary) FROM Employees WHERE salary < (SELECT MAX(salary) FROM Employees)",
      "SELECT salary FROM Employees LIMIT 1 OFFSET 1",
      "SELECT MIN(salary) FROM Employees",
      "SELECT salary FROM Employees GROUP BY salary HAVING COUNT(*) = 2",
    ],
    correctIndex: 0,
    explanation: "Using `WHERE salary < (SELECT MAX(salary) ...)` safely handles duplicate top salaries and returns NULL if none exists.",
  },
];

async function ingestAptitudeQuestions() {
  console.log(`Seeding ${APTITUDE_QUESTIONS.length} Aptitude & Core CS questions...`);
  const existingCount = await prisma.aptitudeQuestion.count();
  if (existingCount >= APTITUDE_QUESTIONS.length) {
    console.log(`AptitudeQuestion table already has ${existingCount} records, skipping duplicate seed.`);
    return;
  }

  // Clear partial seed if any and insert cleanly
  await prisma.aptitudeQuestion.deleteMany({});
  for (const q of APTITUDE_QUESTIONS) {
    await prisma.aptitudeQuestion.create({
      data: {
        category: q.category,
        difficulty: q.difficulty,
        question: q.question,
        optionsJson: JSON.stringify(q.options),
        correctIndex: q.correctIndex,
        explanation: q.explanation,
      },
    });
  }
  console.log(`Seeded ${APTITUDE_QUESTIONS.length} Aptitude & Core CS questions.`);
}

async function main() {
  await ingestCompanyProblems();
  await ingestAptitudeQuestions();
}

main()
  .catch((err) => {
    console.error("Ingestion failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
