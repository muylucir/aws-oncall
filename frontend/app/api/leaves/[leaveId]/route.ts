import { NextResponse } from "next/server";
import { DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getTableName } from "@/lib/aws/dynamodb";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ leaveId: string }> }
) {
  const { leaveId } = await params;

  // leaveId format: {engineerId}::{SK_suffix} (URL-encoded)
  const decoded = decodeURIComponent(leaveId);
  const separatorIndex = decoded.indexOf("::");
  if (separatorIndex === -1) {
    return NextResponse.json(
      { error: "잘못된 휴가 ID 형식입니다" },
      { status: 400 }
    );
  }

  const engineerId = decoded.substring(0, separatorIndex);
  const skSuffix = decoded.substring(separatorIndex + 2);

  try {
    const client = getDynamoDBClient();
    await client.send(
      new DeleteCommand({
        TableName: getTableName(),
        Key: {
          PK: `ENGINEER#${engineerId}`,
          SK: skSuffix,
        },
      })
    );
  } catch {
    // DynamoDB unavailable
  }

  return NextResponse.json({ success: true });
}
