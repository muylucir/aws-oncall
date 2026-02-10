import { NextResponse } from "next/server";
import { GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";
import { computeScheduleRange } from "@/lib/rotation";
import type {
  RotationConfig,
  Leave,
  ManualOverride,
  Engineer,
} from "@/lib/types";

function getDefaultStartDate(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1)
    .toISOString()
    .split("T")[0];
}

function getDefaultEndDate(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0)
    .toISOString()
    .split("T")[0];
}

function buildEngineerLookup(
  engineers: Engineer[]
): Map<string, { name: string; phoneNumber: string }> {
  const lookup = new Map<string, { name: string; phoneNumber: string }>();
  for (const eng of engineers) {
    lookup.set(eng.id, { name: eng.name, phoneNumber: eng.phoneNumber });
  }
  return lookup;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const startDate = searchParams.get("startDate") || getDefaultStartDate();
  const endDate = searchParams.get("endDate") || getDefaultEndDate();
  const teamNameFilter = searchParams.get("teamName");

  try {
    const client = getDynamoDBClient();
    const tableName = getTableName();

    // Fetch all teams first
    const teamsResult = await client.send(
      new QueryCommand({
        TableName: tableName,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": "TEAMS" },
      })
    );
    const teamNames = (teamsResult.Items ?? []).map((t) => t.name as string);

    if (teamNames.length === 0) {
      return NextResponse.json([]);
    }

    // Fetch rotation configs for each team
    const rotationConfigs: RotationConfig[] = [];
    await Promise.all(
      teamNames.map(async (tn) => {
        try {
          const result = await client.send(
            new GetCommand({
              TableName: tableName,
              Key: { PK: `TEAM#${tn}`, SK: "ROTATION_CONFIG" },
            })
          );
          if (result.Item) {
            rotationConfigs.push({
              teamName: result.Item.teamName ?? tn,
              rotationOrder: result.Item.rotationOrder ?? [],
              handoffDay: result.Item.handoffDay ?? 1,
              rotationStartDate: result.Item.rotationStartDate ?? "",
              updatedAt: result.Item.updatedAt ?? "",
            });
          }
        } catch {
          // individual team config fetch failed
        }
      })
    );

    if (rotationConfigs.length === 0) {
      return NextResponse.json([]);
    }

    // Fetch leaves from GSI
    let leaves: Leave[] = [];
    try {
      const leaveResult = await client.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: "GSI1",
          KeyConditionExpression: "GSI1PK = :pk",
          ExpressionAttributeValues: { ":pk": "LEAVES" },
        })
      );
      if (leaveResult.Items) {
        leaves = leaveResult.Items.map((item) => ({
          id: item.leaveId ?? `${item.engineerId}-${item.startDate}`,
          engineerId: item.engineerId,
          engineerName: item.engineerName ?? "",
          startDate: item.startDate,
          endDate: item.endDate,
          reason: item.reason ?? "",
          createdAt: item.createdAt ?? "",
        }));
      }
    } catch {
      // leaves fetch failed, continue with empty
    }

    // Fetch overrides for each team
    const overrides: ManualOverride[] = [];
    await Promise.all(
      teamNames.map(async (tn) => {
        try {
          const overrideResult = await client.send(
            new QueryCommand({
              TableName: tableName,
              KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
              ExpressionAttributeValues: {
                ":pk": `TEAM#${tn}`,
                ":sk": "OVERRIDE#",
              },
            })
          );
          for (const item of overrideResult.Items ?? []) {
            overrides.push({
              teamName: item.teamName ?? tn,
              date: item.date,
              engineerId: item.engineerId,
              engineerName: item.engineerName ?? "",
              phoneNumber: item.phoneNumber ?? "",
              reason: item.reason ?? "",
              createdAt: item.createdAt ?? "",
            });
          }
        } catch {
          // individual team override fetch failed
        }
      })
    );

    // Fetch engineers for lookup
    let engineers: Engineer[] = [];
    try {
      const engResult = await client.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: "GSI1",
          KeyConditionExpression: "GSI1PK = :pk",
          ExpressionAttributeValues: { ":pk": "ENGINEERS" },
        })
      );
      if (engResult.Items) {
        engineers = engResult.Items.map((item) => ({
          id: item.engineerId ?? item.PK?.replace("ENGINEER#", ""),
          name: item.name,
          phoneNumber: item.phoneNumber ?? "",
          email: item.email ?? "",
          active: item.active ?? true,
          teams: item.teams ?? [],
          createdAt: item.createdAt ?? "",
        }));
      }
    } catch {
      // engineers fetch failed
    }

    const engineerLookup = buildEngineerLookup(engineers);

    let entries = computeScheduleRange(
      startDate,
      endDate,
      rotationConfigs,
      leaves,
      overrides,
      engineerLookup
    );

    if (teamNameFilter) {
      entries = entries.filter((e) => e.teamName === teamNameFilter);
    }

    return NextResponse.json(entries);
  } catch (error) {
    console.error("Failed to compute schedules:", error);
    return NextResponse.json([], { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { teamName, date, engineerId, reason } = body;
    const now = new Date().toISOString();

    const client = getDynamoDBClient();

    // Resolve engineer name and phone from DDB
    let engineerName = "";
    let phoneNumber = "";

    try {
      const engResult = await client.send(
        new GetCommand({
          TableName: getTableName(),
          Key: { PK: `ENGINEER#${engineerId}`, SK: "METADATA" },
        })
      );
      if (engResult.Item) {
        engineerName = engResult.Item.name ?? "";
        phoneNumber = engResult.Item.phoneNumber ?? "";
      }
    } catch {
      // engineer lookup failed
    }

    const override = {
      teamName,
      date,
      engineerId,
      engineerName,
      phoneNumber,
      reason: reason ?? "",
      createdAt: now,
    };

    await client.send(
      new PutCommand({
        TableName: getTableName(),
        Item: {
          PK: `TEAM#${teamName}`,
          SK: `OVERRIDE#${date}`,
          teamName,
          date,
          engineerId,
          engineerName,
          phoneNumber,
          reason: reason ?? "",
          createdAt: now,
        },
      })
    );

    return NextResponse.json(override, { status: 201 });
  } catch (error) {
    console.error("Failed to create override:", error);
    return NextResponse.json(
      { error: "오버라이드 생성에 실패했습니다" },
      { status: 400 }
    );
  }
}
