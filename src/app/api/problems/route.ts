import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const company = searchParams.get("company")?.trim() || "";
    const difficulty = searchParams.get("difficulty")?.trim() || "";
    const status = searchParams.get("status")?.trim() || "";
    const search = searchParams.get("search")?.trim() || "";
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, Number.parseInt(searchParams.get("limit") || "30", 10)));

    const where: Record<string, unknown> = {};

    if (difficulty && difficulty !== "All") {
      where.difficulty = difficulty;
    }
    if (status && status !== "All") {
      where.status = status;
    }
    if (search) {
      where.title = { contains: search };
    }
    if (company && company !== "All") {
      where.companies = {
        some: {
          company,
        },
      };
    }

    const [problems, total, companyRows, statusCounts] = await Promise.all([
      prisma.problem.findMany({
        where,
        include: {
          companies: {
            select: { company: true, frequency: true },
            orderBy: { frequency: "desc" },
          },
        },
        orderBy: [{ maxFrequency: "desc" }, { leetcodeId: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.problem.count({ where }),
      prisma.companyProblem.groupBy({
        by: ["company"],
        _count: { problemId: true },
        orderBy: { _count: { problemId: "desc" } },
      }),
      prisma.problem.groupBy({
        by: ["status"],
        _count: { id: true },
      }),
    ]);

    return NextResponse.json({
      problems,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      companies: companyRows.map((c) => ({
        name: c.company,
        count: c._count.problemId,
      })),
      statusSummary: statusCounts.reduce<Record<string, number>>((acc, item) => {
        acc[item.status] = item._count.id;
        return acc;
      }, {}),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load problems" },
      { status: 500 }
    );
  }
}
