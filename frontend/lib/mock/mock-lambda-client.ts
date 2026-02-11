/**
 * In-memory mock Lambda client for test-call API route.
 * Returns a simulated successful InvokeCommand response.
 */
import { InvokeCommand } from "@aws-sdk/client-lambda";

export function createMockLambdaClient() {
  return {
    send(command: InvokeCommand): Promise<unknown> {
      const payloadStr = command.input.Payload
        ? Buffer.from(command.input.Payload as Uint8Array).toString()
        : "{}";

      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(payloadStr);
      } catch {
        // ignore parse error
      }

      const responseBody = {
        statusCode: 200,
        body: {
          alertId: `MOCK-${Date.now()}`,
          teamName: parsed.teamName ?? "unknown",
          isTest: parsed.isTest ?? true,
          message: "Mock Lambda 호출 성공",
        },
      };

      return Promise.resolve({
        StatusCode: 200,
        Payload: Buffer.from(JSON.stringify(responseBody)),
      });
    },
    destroy() { /* noop */ },
  };
}
