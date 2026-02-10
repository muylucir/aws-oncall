import { NextResponse } from "next/server";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";
import type { RotationConfig } from "@/lib/types";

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
        Key: { PK: `TEAM#${teamId}`, SK: "ROTATION_CONFIG" },
      })
    );

    if (!result.Item) {
      return NextResponse.json(
        { error: "로테이션 설정을 찾을 수 없습니다" },
        { status: 404 }
      );
    }

    const config: RotationConfig = {
      teamName: result.Item.teamName ?? teamId,
      rotationOrder: result.Item.rotationOrder ?? [],
      handoffDay: result.Item.handoffDay ?? 1,
      rotationStartDate: result.Item.rotationStartDate ?? "",
      updatedAt: result.Item.updatedAt ?? "",
    };
    return NextResponse.json(config);
  } catch (error) {
    console.error("Failed to fetch rotation config:", error);
    return NextResponse.json(
      { error: "로테이션 설정 조회에 실패했습니다" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ teamId: string }> }
) {
  const { teamId } = await params;

  try {
    const body = await request.json();
    const now = new Date().toISOString();

    const config: RotationConfig = {
      teamName: teamId,
      rotationOrder: body.rotationOrder ?? [],
      handoffDay: body.handoffDay ?? 1,
      rotationStartDate: body.rotationStartDate ?? "",
      updatedAt: now,
    };

    const client = getDynamoDBClient();
    await client.send(
      new PutCommand({
        TableName: getTableName(),
        Item: {
          PK: `TEAM#${teamId}`,
          SK: "ROTATION_CONFIG",
          teamName: config.teamName,
          rotationOrder: config.rotationOrder,
          handoffDay: config.handoffDay,
          rotationStartDate: config.rotationStartDate,
          updatedAt: config.updatedAt,
        },
      })
    );

    return NextResponse.json(config);
  } catch (error) {
    console.error("Failed to update rotation config:", error);
    return NextResponse.json(
      { error: "로테이션 설정 업데이트에 실패했습니다" },
      { status: 400 }
    );
  }
}
