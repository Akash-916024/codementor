import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const problem = await prisma.problem.findUnique({
      where: { slug },
      include: {
        companies: {
          select: { company: true, frequency: true },
          orderBy: { frequency: "desc" },
        },
        submissions: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
        tutorMessages: {
          orderBy: { createdAt: "asc" },
          take: 50,
        },
      },
    });

    if (!problem) {
      return NextResponse.json({ error: "Problem not found" }, { status: 404 });
    }

    return NextResponse.json({ problem });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load problem" },
      { status: 500 }
    );
  }
}
