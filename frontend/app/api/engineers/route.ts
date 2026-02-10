import { NextResponse } from "next/server";
import {
  QueryCommand,
  PutCommand,
  GetCommand,
} from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";
import { ulid } from "ulid";
import type { Engineer } from "@/lib/types";

export async function GET() {
  try {
    const client = getDynamoDBClient();
    const result = await client.send(
      new QueryCommand({
        TableName: getTableName(),
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": "ENGINEERS" },
      })
    );
    const engineers: Engineer[] = (result.Items ?? []).map((item) => ({
      id: item.engineerId ?? item.PK?.replace("ENGINEER#", ""),
      name: item.name,
      phoneNumber: item.phoneNumber ?? "",
      email: item.email ?? "",
      active: item.active ?? true,
      teams: item.teams ?? [],
      createdAt: item.createdAt ?? "",
    }));
    return NextResponse.json(engineers);
  } catch (error) {
    console.error("Failed to fetch engineers:", error);
    return NextResponse.json([], { status: 500 });
  }
}

async function updateTeamMemberCount(
  client: ReturnType<typeof getDynamoDBClient>,
  tableName: string,
  teamName: string
) {
  try {
    // Count MEMBER# items for this team
    const memberResult = await client.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
        ExpressionAttributeValues: {
          ":pk": `TEAM#${teamName}`,
          ":sk": "MEMBER#",
        },
        Select: "COUNT",
      })
    );
    const count = memberResult.Count ?? 0;

    // Get current team METADATA to preserve other fields
    const teamResult = await client.send(
      new GetCommand({
        TableName: tableName,
        Key: { PK: `TEAM#${teamName}`, SK: "METADATA" },
      })
    );
    if (teamResult.Item) {
      await client.send(
        new PutCommand({
          TableName: tableName,
          Item: {
            ...teamResult.Item,
            memberCount: count,
            updatedAt: new Date().toISOString(),
          },
        })
      );
    }
  } catch {
    // Failed to update team member count
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const id = ulid();
    const now = new Date().toISOString();
    const teams: string[] = body.teams ?? [];

    const client = getDynamoDBClient();
    const tableName = getTableName();

    // Create ENGINEER# METADATA
    await client.send(
      new PutCommand({
        TableName: tableName,
        Item: {
          PK: `ENGINEER#${id}`,
          SK: "METADATA",
          GSI1PK: "ENGINEERS",
          GSI1SK: body.name,
          engineerId: id,
          name: body.name,
          phoneNumber: body.phoneNumber,
          email: body.email,
          active: true,
          teams,
          createdAt: now,
        },
      })
    );

    // For each team, create MEMBER# item
    await Promise.all(
      teams.map(async (teamName: string) => {
        await client.send(
          new PutCommand({
            TableName: tableName,
            Item: {
              PK: `TEAM#${teamName}`,
              SK: `MEMBER#${id}`,
              GSI1PK: `ENGINEER#${id}`,
              GSI1SK: `TEAM#${teamName}`,
              engineerId: id,
              engineerName: body.name,
            },
          })
        );
        // Update team's memberCount
        await updateTeamMemberCount(client, tableName, teamName);
      })
    );

    const engineer: Engineer = {
      id,
      name: body.name,
      phoneNumber: body.phoneNumber,
      email: body.email,
      active: true,
      teams,
      createdAt: now,
    };
    return NextResponse.json(engineer, { status: 201 });
  } catch (error) {
    console.error("Failed to create engineer:", error);
    return NextResponse.json(
      { error: "엔지니어 등록에 실패했습니다" },
      { status: 400 }
    );
  }
}
