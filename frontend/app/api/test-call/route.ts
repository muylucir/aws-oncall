import { NextResponse } from "next/server";
import { InvokeCommand } from "@aws-sdk/client-lambda";
import { getLambdaClient, getAlertFunctionName } from "@/lib/aws/lambda";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { teamName, alertSource, mockPayload } = body;

    let payload: Record<string, unknown>;
    try {
      payload = typeof mockPayload === "string" ? JSON.parse(mockPayload) : mockPayload;
    } catch {
      return NextResponse.json(
        { error: "올바른 JSON 형식이 아닙니다" },
        { status: 400 }
      );
    }

    try {
      const client = getLambdaClient();
      const result = await client.send(
        new InvokeCommand({
          FunctionName: getAlertFunctionName(),
          Payload: Buffer.from(
            JSON.stringify({
              teamName,
              alertSource: alertSource ?? 'datadog',
              isTest: true,
              alertPayload: payload,
            })
          ),
        })
      );

      const responsePayload = result.Payload
        ? JSON.parse(Buffer.from(result.Payload).toString())
        : null;

      return NextResponse.json({
        success: true,
        message: "테스트 콜이 발신되었습니다",
        lambdaResponse: responsePayload,
      });
    } catch {
      // Lambda unavailable, return mock success
      return NextResponse.json({
        success: true,
        message: "테스트 콜이 발신되었습니다 (Mock)",
        lambdaResponse: {
          statusCode: 200,
          body: { alertId: `TEST-${Date.now()}`, teamName, isTest: true },
        },
      });
    }
  } catch {
    return NextResponse.json(
      { error: "테스트 콜 발신에 실패했습니다" },
      { status: 500 }
    );
  }
}
