import { NextResponse } from "next/server";
import { QueryCommand, PutCommand, GetCommand } from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";
import { ulid } from "ulid";
import type { Leave } from "@/lib/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const engineerIdFilter = searchParams.get("engineerId");

  try {
    const client = getDynamoDBClient();
    const result = await client.send(
      new QueryCommand({
        TableName: getTableName(),
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": "LEAVES" },
      })
    );
    let leaves: Leave[] = (result.Items ?? []).map((item) => ({
      id: item.leaveId ?? item.SK?.replace("LEAVE#", ""),
      engineerId: item.engineerId ?? item.PK?.replace("ENGINEER#", ""),
      engineerName: item.engineerName ?? "",
      startDate: item.startDate ?? "",
      endDate: item.endDate ?? "",
      reason: item.reason ?? "",
      createdAt: item.createdAt ?? "",
    }));
    if (engineerIdFilter) {
      leaves = leaves.filter((l) => l.engineerId === engineerIdFilter);
    }
    return NextResponse.json(leaves);
  } catch (error) {
    console.error("Failed to fetch leaves:", error);
    return NextResponse.json([], { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const id = ulid();
    const now = new Date().toISOString();

    // Resolve engineerName: use body.engineerName if provided, otherwise query DynamoDB
    let engineerName = body.engineerName ?? "";
    if (!engineerName && body.engineerId) {
      try {
        const client = getDynamoDBClient();
        const engResult = await client.send(
          new GetCommand({
            TableName: getTableName(),
            Key: { PK: `ENGINEER#${body.engineerId}`, SK: "METADATA" },
          })
        );
        if (engResult.Item) {
          engineerName = engResult.Item.name ?? "";
        }
      } catch {
        // DynamoDB unavailable for name lookup
      }
    }

    const skSuffix = `LEAVE#${body.startDate}#${id}`;

    const client = getDynamoDBClient();
    await client.send(
      new PutCommand({
        TableName: getTableName(),
        Item: {
          PK: `ENGINEER#${body.engineerId}`,
          SK: skSuffix,
          GSI1PK: "LEAVES",
          GSI1SK: body.startDate,
          leaveId: id,
          engineerId: body.engineerId,
          engineerName,
          startDate: body.startDate,
          endDate: body.endDate,
          reason: body.reason ?? "",
          createdAt: now,
        },
      })
    );

    const leave: Leave = {
      id,
      engineerId: body.engineerId,
      engineerName,
      startDate: body.startDate,
      endDate: body.endDate,
      reason: body.reason ?? "",
      createdAt: now,
    };
    return NextResponse.json(leave, { status: 201 });
  } catch (error) {
    console.error("Failed to create leave:", error);
    return NextResponse.json(
      { error: "휴가 등록에 실패했습니다" },
      { status: 400 }
    );
  }
}
