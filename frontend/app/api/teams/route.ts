import { NextResponse } from "next/server";
import { QueryCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";
import type { Team, TeamMember } from "@/lib/types";

export async function GET() {
  try {
    const client = getDynamoDBClient();
    const result = await client.send(
      new QueryCommand({
        TableName: getTableName(),
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": "TEAMS" },
      })
    );
    const teamItems = result.Items ?? [];

    // For each team, query MEMBER# items
    const teamsWithMembers = await Promise.all(
      teamItems.map(async (item) => {
        let members: TeamMember[] = [];
        try {
          const memberResult = await client.send(
            new QueryCommand({
              TableName: getTableName(),
              KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
              ExpressionAttributeValues: {
                ":pk": `TEAM#${item.name}`,
                ":sk": "MEMBER#",
              },
            })
          );
          members = (memberResult.Items ?? []).map((m) => ({
            engineerId: m.engineerId,
            engineerName: m.engineerName,
          }));
        } catch {
          // Failed to query members, continue with empty array
        }

        const team: Team = {
          id: item.name,
          name: item.name,
          description: item.description ?? "",
          memberCount: members.length,
          currentOncall: item.currentOncall,
          members,
          createdAt: item.createdAt ?? "",
          updatedAt: item.updatedAt ?? "",
        };
        return team;
      })
    );

    return NextResponse.json(teamsWithMembers);
  } catch (error) {
    console.error("Failed to fetch teams:", error);
    return NextResponse.json([], { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, description } = body;
    const now = new Date().toISOString();

    const client = getDynamoDBClient();
    await client.send(
      new PutCommand({
        TableName: getTableName(),
        Item: {
          PK: `TEAM#${name}`,
          SK: "METADATA",
          GSI1PK: "TEAMS",
          GSI1SK: name,
          name,
          description,
          memberCount: 0,
          createdAt: now,
          updatedAt: now,
        },
      })
    );

    const team: Team = {
      id: name,
      name,
      description,
      memberCount: 0,
      members: [],
      createdAt: now,
      updatedAt: now,
    };
    return NextResponse.json(team, { status: 201 });
  } catch (error) {
    console.error("Failed to create team:", error);
    return NextResponse.json(
      { error: "팀 생성에 실패했습니다" },
      { status: 400 }
    );
  }
}
