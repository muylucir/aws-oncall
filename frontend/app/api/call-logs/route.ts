import { NextResponse } from "next/server";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { getDynamoDBClient, getCallLogsTableName } from "@/lib/aws/dynamodb";
import type { AlertLog, PaginatedResponse } from "@/lib/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const teamName = searchParams.get("teamName");
  const status = searchParams.get("status");
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const cursor = searchParams.get("cursor");
  const limit = parseInt(searchParams.get("limit") ?? "20", 10);
  const includeTest = searchParams.get("includeTest") === "true";

  try {
    const client = getDynamoDBClient();
    const result = await client.send(
      new QueryCommand({
        TableName: getCallLogsTableName(),
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk",
        ExpressionAttributeValues: { ":pk": "ALERTS" },
        Limit: limit,
        ...(cursor
          ? { ExclusiveStartKey: JSON.parse(Buffer.from(cursor, "base64").toString()) }
          : {}),
        ScanIndexForward: false,
      })
    );

    let logs: AlertLog[] = (result.Items ?? []).map((item) => ({
      id: item.alertId ?? item.PK,
      teamName: item.teamName ?? "",
      alertTitle: item.alertTitle ?? "",
      alertSource: item.alertSource ?? 'datadog',
      sourceAlertId: item.sourceAlertId ?? item.monitorId ?? '',
      monitorId: item.monitorId ?? item.sourceAlertId ?? '',
      status: item.status ?? "in-progress",
      callAttempts: item.callAttempts ?? [],
      totalAttempts: item.totalAttempts ?? 0,
      maxRetries: item.maxRetries ?? 3,
      isTest: item.isTest ?? false,
      alertPayload: item.alertPayload ?? {},
      resolvedAt: item.resolvedAt,
      createdAt: item.createdAt ?? "",
    }));

    if (teamName) logs = logs.filter((l) => l.teamName === teamName);
    if (status) logs = logs.filter((l) => l.status === status);
    if (!includeTest) logs = logs.filter((l) => !l.isTest);
    if (startDate) logs = logs.filter((l) => l.createdAt >= startDate);
    if (endDate) logs = logs.filter((l) => l.createdAt <= endDate);

    const response: PaginatedResponse<AlertLog> = {
      data: logs,
      nextCursor: result.LastEvaluatedKey
        ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString("base64")
        : undefined,
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error("Failed to fetch call logs:", error);
    const response: PaginatedResponse<AlertLog> = {
      data: [],
    };
    return NextResponse.json(response, { status: 500 });
  }
}
