"use client";

import { format } from "date-fns";
import { ko } from "date-fns/locale";

import Modal from "@cloudscape-design/components/modal";
import Box from "@cloudscape-design/components/box";
import SpaceBetween from "@cloudscape-design/components/space-between";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import StatusIndicator from "@cloudscape-design/components/status-indicator";

import Badge from "@cloudscape-design/components/badge";

import type { AlertLog, CallAttempt } from "@/lib/types";

function attemptStatusIndicator(status: CallAttempt["status"]) {
  switch (status) {
    case "acknowledged":
      return <StatusIndicator type="success">확인</StatusIndicator>;
    case "connected":
      return <StatusIndicator type="info">연결됨</StatusIndicator>;
    case "initiated":
      return <StatusIndicator type="in-progress">발신중</StatusIndicator>;
    case "no-answer":
      return <StatusIndicator type="stopped">무응답</StatusIndicator>;
    case "failed":
      return <StatusIndicator type="error">실패</StatusIndicator>;
    case "busy":
      return <StatusIndicator type="warning">통화중</StatusIndicator>;
    default:
      return <StatusIndicator type="info">{status}</StatusIndicator>;
  }
}

/** Color for the timeline dot based on attempt status */
function dotColor(status: CallAttempt["status"]): string {
  switch (status) {
    case "acknowledged":
      return "#037f0c";
    case "connected":
      return "#0972d3";
    case "initiated":
      return "#0972d3";
    case "no-answer":
      return "#5f6b7a";
    case "failed":
      return "#d91515";
    case "busy":
      return "#8d6605";
    default:
      return "#5f6b7a";
  }
}

export function CallLogDetailDialog({
  log,
  open,
  onOpenChange,
}: {
  log: AlertLog | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!log) return null;

  return (
    <Modal
      visible={open}
      onDismiss={() => onOpenChange(false)}
      header={log.alertTitle}
      size="medium"
    >
      <SpaceBetween size="l">
        {/* Alert Source */}
        <Box>
          <Box variant="awsui-key-label" display="inline">알림 소스: </Box>
          <Badge color="blue">{log.alertSource ?? 'datadog'}</Badge>
        </Box>

        {/* Metadata */}
        <ColumnLayout columns={3} variant="text-grid">
          <div>
            <Box variant="awsui-key-label">소스 알림 ID</Box>
            <Box variant="code">{log.sourceAlertId ?? log.monitorId ?? '-'}</Box>
          </div>
          <div>
            <Box variant="awsui-key-label">생성 시각</Box>
            <Box>
              {format(new Date(log.createdAt), "yyyy-MM-dd HH:mm:ss", {
                locale: ko,
              })}
            </Box>
          </div>
          <div>
            <Box variant="awsui-key-label">팀</Box>
            <Box>{log.teamName}</Box>
          </div>
        </ColumnLayout>

        {/* Divider */}
        <Box padding={{ top: "xs", bottom: "xs" }}>
          <hr
            style={{
              border: "none",
              borderTop: "1px solid #e9ebed",
              margin: 0,
            }}
          />
        </Box>

        {/* Call Attempts Timeline */}
        <div>
          <Box variant="h4" margin={{ bottom: "s" }}>
            콜 시도 이력
          </Box>
          <div style={{ position: "relative", paddingLeft: 24 }}>
            {/* Vertical timeline line */}
            <div
              style={{
                position: "absolute",
                left: 8,
                top: 4,
                bottom: 4,
                width: 1,
                backgroundColor: "#e9ebed",
              }}
            />
            <SpaceBetween size="m">
              {log.callAttempts.map((attempt, i) => (
                <div key={i} style={{ position: "relative" }}>
                  {/* Timeline dot */}
                  <div
                    style={{
                      position: "absolute",
                      left: -20,
                      top: 6,
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      backgroundColor: dotColor(attempt.status),
                      border: "2px solid #ffffff",
                    }}
                  />
                  {/* Attempt card */}
                  <div
                    style={{
                      border: "1px solid #e9ebed",
                      borderRadius: 8,
                      padding: 12,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: 6,
                      }}
                    >
                      <Box fontWeight="bold" fontSize="body-s">
                        #{attempt.attempt} {attempt.engineerName}
                      </Box>
                      {attemptStatusIndicator(attempt.status)}
                    </div>
                    <SpaceBetween size="xxxs">
                      <Box color="text-body-secondary" fontSize="body-s">
                        전화번호: {attempt.phoneNumber}
                      </Box>
                      <Box color="text-body-secondary" fontSize="body-s">
                        시각:{" "}
                        {format(new Date(attempt.calledAt), "HH:mm:ss", {
                          locale: ko,
                        })}
                      </Box>
                      {attempt.duration > 0 && (
                        <Box color="text-body-secondary" fontSize="body-s">
                          통화시간: {attempt.duration}초
                        </Box>
                      )}
                    </SpaceBetween>
                  </div>
                </div>
              ))}
            </SpaceBetween>
          </div>
        </div>

        {/* Divider */}
        <Box padding={{ top: "xs", bottom: "xs" }}>
          <hr
            style={{
              border: "none",
              borderTop: "1px solid #e9ebed",
              margin: 0,
            }}
          />
        </Box>

        {/* Raw Payload */}
        <div>
          <Box variant="h4" margin={{ bottom: "s" }}>
            원본 페이로드
          </Box>
          <div
            style={{
              height: 200,
              overflowY: "auto",
              border: "1px solid #e9ebed",
              borderRadius: 8,
              padding: 12,
            }}
          >
            <pre
              style={{
                margin: 0,
                fontSize: 12,
                fontFamily: "monospace",
                whiteSpace: "pre-wrap",
                wordBreak: "break-all",
              }}
            >
              {JSON.stringify(log.alertPayload, null, 2)}
            </pre>
          </div>
        </div>
      </SpaceBetween>
    </Modal>
  );
}
