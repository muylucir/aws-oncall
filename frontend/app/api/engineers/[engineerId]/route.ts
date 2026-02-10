import { NextResponse } from "next/server";
import {
  GetCommand,
  PutCommand,
  DeleteCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";

async function updateTeamMemberCount(
  client: ReturnType<typeof getDynamoDBClient>,
  tableName: string,
  teamName: string
) {
  try {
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

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ engineerId: string }> }
) {
  const { engineerId } = await params;

  try {
    const client = getDynamoDBClient();
    const result = await client.send(
      new GetCommand({
        TableName: getTableName(),
        Key: { PK: `ENGINEER#${engineerId}`, SK: "METADATA" },
      })
    );
    if (!result.Item) {
      return NextResponse.json(
        { error: "엔지니어를 찾을 수 없습니다" },
        { status: 404 }
      );
    }
    return NextResponse.json({
      id: result.Item.engineerId ?? engineerId,
      name: result.Item.name,
      phoneNumber: result.Item.phoneNumber ?? "",
      email: result.Item.email ?? "",
      active: result.Item.active ?? true,
      teams: result.Item.teams ?? [],
      createdAt: result.Item.createdAt ?? "",
    });
  } catch (error) {
    console.error("Failed to fetch engineer:", error);
    return NextResponse.json(
      { error: "엔지니어 조회에 실패했습니다" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ engineerId: string }> }
) {
  const { engineerId } = await params;
  const body = await request.json();
  const now = new Date().toISOString();
  const newTeams: string[] = body.teams ?? [];

  try {
    const client = getDynamoDBClient();
    const tableName = getTableName();

    // Get current engineer to compute diff
    const currentResult = await client.send(
      new GetCommand({
        TableName: tableName,
        Key: { PK: `ENGINEER#${engineerId}`, SK: "METADATA" },
      })
    );
    const currentTeams: string[] = currentResult.Item?.teams ?? [];
    const currentName: string = currentResult.Item?.name ?? "";

    const teamsToAdd = newTeams.filter((t) => !currentTeams.includes(t));
    const teamsToRemove = currentTeams.filter((t) => !newTeams.includes(t));
    const teamsKept = newTeams.filter((t) => currentTeams.includes(t));
    const nameChanged = body.name !== currentName;

    // Update ENGINEER# METADATA
    await client.send(
      new PutCommand({
        TableName: tableName,
        Item: {
          PK: `ENGINEER#${engineerId}`,
          SK: "METADATA",
          GSI1PK: "ENGINEERS",
          GSI1SK: body.name,
          engineerId,
          name: body.name,
          phoneNumber: body.phoneNumber,
          email: body.email,
          active: body.active ?? true,
          teams: newTeams,
          updatedAt: now,
        },
      })
    );

    // For teamsToAdd: create new MEMBER# items
    await Promise.all(
      teamsToAdd.map(async (teamName) => {
        await client.send(
          new PutCommand({
            TableName: tableName,
            Item: {
              PK: `TEAM#${teamName}`,
              SK: `MEMBER#${engineerId}`,
              GSI1PK: `ENGINEER#${engineerId}`,
              GSI1SK: `TEAM#${teamName}`,
              engineerId,
              engineerName: body.name,
            },
          })
        );
        await updateTeamMemberCount(client, tableName, teamName);
      })
    );

    // For teamsToRemove: delete MEMBER# items
    await Promise.all(
      teamsToRemove.map(async (teamName) => {
        await client.send(
          new DeleteCommand({
            TableName: tableName,
            Key: {
              PK: `TEAM#${teamName}`,
              SK: `MEMBER#${engineerId}`,
            },
          })
        );
        await updateTeamMemberCount(client, tableName, teamName);
      })
    );

    // If name changed, update existing MEMBER# items with new engineerName
    if (nameChanged && teamsKept.length > 0) {
      await Promise.all(
        teamsKept.map(async (teamName) => {
          await client.send(
            new PutCommand({
              TableName: tableName,
              Item: {
                PK: `TEAM#${teamName}`,
                SK: `MEMBER#${engineerId}`,
                GSI1PK: `ENGINEER#${engineerId}`,
                GSI1SK: `TEAM#${teamName}`,
                engineerId,
                engineerName: body.name,
              },
            })
          );
        })
      );
    }
  } catch (error) {
    console.error("Failed to update engineer:", error);
    return NextResponse.json(
      { error: "엔지니어 수정에 실패했습니다" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ...body, id: engineerId, updatedAt: now });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ engineerId: string }> }
) {
  const { engineerId } = await params;

  try {
    const client = getDynamoDBClient();
    const tableName = getTableName();

    // Get engineer to find their teams
    const engResult = await client.send(
      new GetCommand({
        TableName: tableName,
        Key: { PK: `ENGINEER#${engineerId}`, SK: "METADATA" },
      })
    );
    const teams: string[] = engResult.Item?.teams ?? [];

    // Delete ENGINEER# METADATA
    await client.send(
      new DeleteCommand({
        TableName: tableName,
        Key: { PK: `ENGINEER#${engineerId}`, SK: "METADATA" },
      })
    );

    // For each team, delete MEMBER# item and update memberCount
    await Promise.all(
      teams.map(async (teamName) => {
        try {
          await client.send(
            new DeleteCommand({
              TableName: tableName,
              Key: {
                PK: `TEAM#${teamName}`,
                SK: `MEMBER#${engineerId}`,
              },
            })
          );
          await updateTeamMemberCount(client, tableName, teamName);
        } catch {
          // Failed to clean up team member
        }
      })
    );
  } catch (error) {
    console.error("Failed to delete engineer:", error);
    return NextResponse.json(
      { error: "엔지니어 삭제에 실패했습니다" },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
