import { NextResponse } from "next/server";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";
import type { SystemSettings } from "@/lib/types";

const DEFAULT_SETTINGS: SystemSettings = {
  maxRetryCount: 3,
  retryDelaySeconds: 60,
  escalationThreshold: 2,
  dedupCooldownMinutes: 15,
  quietHoursStart: "22:00",
  quietHoursEnd: "08:00",
  connectInstanceId: "",
  contactFlowId: "",
  sourcePhoneNumber: "",
};

export async function GET() {
  try {
    const client = getDynamoDBClient();
    const result = await client.send(
      new GetCommand({
        TableName: getTableName(),
        Key: { PK: "CONFIG", SK: "SYSTEM_SETTINGS" },
      })
    );
    if (result.Item) {
      const settings: SystemSettings = {
        maxRetryCount: result.Item.maxRetryCount ?? DEFAULT_SETTINGS.maxRetryCount,
        retryDelaySeconds: result.Item.retryDelaySeconds ?? DEFAULT_SETTINGS.retryDelaySeconds,
        escalationThreshold: result.Item.escalationThreshold ?? DEFAULT_SETTINGS.escalationThreshold,
        dedupCooldownMinutes: result.Item.dedupCooldownMinutes ?? DEFAULT_SETTINGS.dedupCooldownMinutes,
        quietHoursStart: result.Item.quietHoursStart ?? DEFAULT_SETTINGS.quietHoursStart,
        quietHoursEnd: result.Item.quietHoursEnd ?? DEFAULT_SETTINGS.quietHoursEnd,
        connectInstanceId: result.Item.connectInstanceId ?? DEFAULT_SETTINGS.connectInstanceId,
        contactFlowId: result.Item.contactFlowId ?? DEFAULT_SETTINGS.contactFlowId,
        sourcePhoneNumber: result.Item.sourcePhoneNumber ?? DEFAULT_SETTINGS.sourcePhoneNumber,
      };
      return NextResponse.json(settings);
    }
    return NextResponse.json(DEFAULT_SETTINGS);
  } catch (error) {
    console.error("Failed to fetch settings:", error);
    return NextResponse.json(DEFAULT_SETTINGS);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();

    const client = getDynamoDBClient();
    await client.send(
      new PutCommand({
        TableName: getTableName(),
        Item: {
          PK: "CONFIG",
          SK: "SYSTEM_SETTINGS",
          ...body,
          updatedAt: new Date().toISOString(),
        },
      })
    );

    return NextResponse.json(body);
  } catch (error) {
    console.error("Failed to save settings:", error);
    return NextResponse.json(
      { error: "설정 저장에 실패했습니다" },
      { status: 500 }
    );
  }
}
