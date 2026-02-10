import { NextResponse } from "next/server";
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  BatchWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";
import type { TeamMember } from "@/lib/types";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ teamId: string }> }
) {
  const { teamId } = await params;

  try {
    const client = getDynamoDBClient();
    const result = await client.send(
      new GetCommand({
        TableName: getTableName(),
        Key: { PK: `TEAM#${teamId}`, SK: "METADATA" },
      })
    );
    if (!result.Item) {
      return NextResponse.json(
        { error: "팀을 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    // Query MEMBER# items for this team
    let members: TeamMember[] = [];
    try {
      const memberResult = await client.send(
        new QueryCommand({
          TableName: getTableName(),
          KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
          ExpressionAttributeValues: {
            ":pk": `TEAM#${teamId}`,
            ":sk": "MEMBER#",
          },
        })
      );
      members = (memberResult.Items ?? []).map((m) => ({
        engineerId: m.engineerId,
        engineerName: m.engineerName,
      }));
    } catch {
      // Failed to query members
    }

    return NextResponse.json({
      id: result.Item.name,
      name: result.Item.name,
      description: result.Item.description ?? "",
      memberCount: members.length,
      currentOncall: result.Item.currentOncall,
      members,
      createdAt: result.Item.createdAt ?? "",
      updatedAt: result.Item.updatedAt ?? "",
    });
  } catch (error) {
    console.error("Failed to fetch team:", error);
    return NextResponse.json(
      { error: "팀 조회에 실패했습니다" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ teamId: string }> }
) {
  const { teamId } = await params;
  const body = await request.json();
  const now = new Date().toISOString();

  try {
    const client = getDynamoDBClient();
    await client.send(
      new PutCommand({
        TableName: getTableName(),
        Item: {
          PK: `TEAM#${teamId}`,
          SK: "METADATA",
          GSI1PK: "TEAMS",
          GSI1SK: body.name ?? teamId,
          name: body.name ?? teamId,
          description: body.description ?? "",
          memberCount: body.memberCount ?? 0,
          currentOncall: body.currentOncall,
          updatedAt: now,
        },
      })
    );
  } catch (error) {
    console.error("Failed to update team:", error);
    return NextResponse.json(
      { error: "팀 수정에 실패했습니다" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ...body, id: teamId, updatedAt: now });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ teamId: string }> }
) {
  const { teamId } = await params;

  try {
    const client = getDynamoDBClient();
    const tableName = getTableName();

    // Query ALL items under PK=TEAM#{teamId}
    const allItemsResult = await client.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "PK = :pk",
        ExpressionAttributeValues: { ":pk": `TEAM#${teamId}` },
      })
    );
    const allItems = allItemsResult.Items ?? [];

    // Collect member engineerIds before deleting
    const memberItems = allItems.filter(
      (item) => typeof item.SK === "string" && item.SK.startsWith("MEMBER#")
    );

    // Batch delete all items under this team PK
    if (allItems.length > 0) {
      // BatchWrite supports max 25 items per request
      const chunks = [];
      for (let i = 0; i < allItems.length; i += 25) {
        chunks.push(allItems.slice(i, i + 25));
      }
      await Promise.all(
        chunks.map((chunk) =>
          client.send(
            new BatchWriteCommand({
              RequestItems: {
                [tableName]: chunk.map((item) => ({
                  DeleteRequest: {
                    Key: { PK: item.PK, SK: item.SK },
                  },
                })),
              },
            })
          )
        )
      );
    }

    // Update each associated engineer's teams[] array to remove this team
    await Promise.all(
      memberItems.map(async (member) => {
        try {
          const engineerId = member.engineerId;
          const engResult = await client.send(
            new GetCommand({
              TableName: tableName,
              Key: { PK: `ENGINEER#${engineerId}`, SK: "METADATA" },
            })
          );
          if (engResult.Item) {
            const currentTeams: string[] = engResult.Item.teams ?? [];
            const updatedTeams = currentTeams.filter((t: string) => t !== teamId);
            await client.send(
              new PutCommand({
                TableName: tableName,
                Item: {
                  ...engResult.Item,
                  teams: updatedTeams,
                },
              })
            );
          }
        } catch {
          // Failed to update engineer, continue
        }
      })
    );
  } catch (error) {
    console.error("Failed to delete team:", error);
    return NextResponse.json(
      { error: "팀 삭제에 실패했습니다" },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
