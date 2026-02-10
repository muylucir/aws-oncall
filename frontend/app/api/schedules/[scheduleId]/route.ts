import { NextResponse } from "next/server";
import { GetCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";

function parseOverrideId(scheduleId: string) {
  const decoded = decodeURIComponent(scheduleId);
  const [teamName, date] = decoded.split("::");
  return { teamName, date };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ scheduleId: string }> }
) {
  const { scheduleId } = await params;
  const { teamName, date } = parseOverrideId(scheduleId);

  try {
    const client = getDynamoDBClient();
    const result = await client.send(
      new GetCommand({
        TableName: getTableName(),
        Key: { PK: `TEAM#${teamName}`, SK: `OVERRIDE#${date}` },
      })
    );
    if (!result.Item) {
      return NextResponse.json(
        { error: "오버라이드를 찾을 수 없습니다" },
        { status: 404 }
      );
    }
    return NextResponse.json({
      teamName: result.Item.teamName ?? teamName,
      date: result.Item.date ?? date,
      engineerId: result.Item.engineerId,
      engineerName: result.Item.engineerName ?? "",
      phoneNumber: result.Item.phoneNumber ?? "",
      reason: result.Item.reason ?? "",
      createdAt: result.Item.createdAt ?? "",
    });
  } catch (error) {
    console.error("Failed to fetch override:", error);
    return NextResponse.json(
      { error: "오버라이드 조회에 실패했습니다" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ scheduleId: string }> }
) {
  const { scheduleId } = await params;
  const { teamName, date } = parseOverrideId(scheduleId);

  try {
    const client = getDynamoDBClient();
    await client.send(
      new DeleteCommand({
        TableName: getTableName(),
        Key: { PK: `TEAM#${teamName}`, SK: `OVERRIDE#${date}` },
      })
    );
  } catch (error) {
    console.error("Failed to delete override:", error);
    return NextResponse.json(
      { error: "오버라이드 삭제에 실패했습니다" },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
