"use client";

import { useEffect } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Form from "@cloudscape-design/components/form";
import Spinner from "@cloudscape-design/components/spinner";
import Box from "@cloudscape-design/components/box";
import TimeInput from "@cloudscape-design/components/time-input";

import { useSettings } from "@/hooks/use-settings";
import { useFlash } from "@/components/cloudscape/flash-context";
import { settingsSchema, type SettingsFormValues } from "@/lib/validators";

export default function SettingsPage() {
  const { settings, isLoading, updateSettings } = useSettings();
  const flash = useFlash();

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      maxRetryCount: 3,
      retryDelaySeconds: 60,
      escalationThreshold: 2,
      dedupCooldownMinutes: 15,
      quietHoursStart: "22:00",
      quietHoursEnd: "08:00",
    },
  });

  useEffect(() => {
    if (settings) {
      reset({
        maxRetryCount: settings.maxRetryCount,
        retryDelaySeconds: settings.retryDelaySeconds,
        escalationThreshold: settings.escalationThreshold,
        dedupCooldownMinutes: settings.dedupCooldownMinutes,
        quietHoursStart: settings.quietHoursStart,
        quietHoursEnd: settings.quietHoursEnd,
      });
    }
  }, [settings, reset]);

  const onSubmit = async (values: SettingsFormValues) => {
    try {
      await updateSettings(values);
      flash.success("설정이 저장되었습니다");
    } catch {
      flash.error("설정 저장에 실패했습니다");
    }
  };

  if (isLoading) {
    return (
      <Box textAlign="center" padding="l">
        <Spinner size="large" />
      </Box>
    );
  }

  return (
    <ContentLayout header={<Header variant="h1">시스템 설정</Header>}>
      <form onSubmit={handleSubmit(onSubmit)}>
        <Form
          actions={
            <Button variant="primary" onClick={() => handleSubmit(onSubmit)()} loading={isSubmitting}>
              저장
            </Button>
          }
        >
          <SpaceBetween size="l">
            <Container
              header={
                <Header
                  variant="h2"
                  description="알람 발생 시 콜 재시도 횟수 및 간격을 설정합니다"
                >
                  콜 재시도 설정
                </Header>
              }
            >
              <SpaceBetween size="m">
                <Controller
                  control={control}
                  name="maxRetryCount"
                  render={({ field }) => (
                    <FormField
                      label="최대 재시도 횟수"
                      errorText={errors.maxRetryCount?.message}
                    >
                      <Input
                        type="number"
                        value={String(field.value ?? "")}
                        onChange={({ detail }) =>
                          field.onChange(parseInt(detail.value, 10) || 0)
                        }
                        onBlur={field.onBlur}
                      />
                    </FormField>
                  )}
                />
                <Controller
                  control={control}
                  name="retryDelaySeconds"
                  render={({ field }) => (
                    <FormField
                      label="재시도 간격 (초)"
                      errorText={errors.retryDelaySeconds?.message}
                    >
                      <Input
                        type="number"
                        value={String(field.value ?? "")}
                        onChange={({ detail }) =>
                          field.onChange(parseInt(detail.value, 10) || 0)
                        }
                        onBlur={field.onBlur}
                      />
                    </FormField>
                  )}
                />
                <Controller
                  control={control}
                  name="escalationThreshold"
                  render={({ field }) => (
                    <FormField
                      label="에스컬레이션 기준 (회)"
                      errorText={errors.escalationThreshold?.message}
                    >
                      <Input
                        type="number"
                        value={String(field.value ?? "")}
                        onChange={({ detail }) =>
                          field.onChange(parseInt(detail.value, 10) || 0)
                        }
                        onBlur={field.onBlur}
                      />
                    </FormField>
                  )}
                />
              </SpaceBetween>
            </Container>

            <Container
              header={
                <Header
                  variant="h2"
                  description="동일한 알림이 반복 수신될 때 중복 호출을 방지합니다 (0이면 비활성화)"
                >
                  알림 중복 제거
                </Header>
              }
            >
              <Controller
                control={control}
                name="dedupCooldownMinutes"
                render={({ field }) => (
                  <FormField
                    label="중복 제거 쿨다운 (분)"
                    description="같은 알림이 이 시간 내에 다시 발생하면 무시합니다"
                    errorText={errors.dedupCooldownMinutes?.message}
                  >
                    <Input
                      type="number"
                      value={String(field.value ?? "")}
                      onChange={({ detail }) =>
                        field.onChange(parseInt(detail.value, 10) || 0)
                      }
                      onBlur={field.onBlur}
                    />
                  </FormField>
                )}
              />
            </Container>

            <Container
              header={
                <Header
                  variant="h2"
                  description="현재 연결된 Amazon Connect 인스턴스 정보입니다 (읽기 전용)"
                >
                  Amazon Connect 정보
                </Header>
              }
            >
              <SpaceBetween size="m">
                <FormField label="Instance ID">
                  <Input
                    value={settings?.connectInstanceId ?? ""}
                    readOnly
                  />
                </FormField>
                <FormField label="Contact Flow ID">
                  <Input
                    value={settings?.contactFlowId ?? ""}
                    readOnly
                  />
                </FormField>
                <FormField label="발신 전화번호">
                  <Input
                    value={settings?.sourcePhoneNumber ?? ""}
                    readOnly
                  />
                </FormField>
              </SpaceBetween>
            </Container>

            <Container
              header={
                <Header
                  variant="h2"
                  description="Quiet Hours 동안에는 알림이 지연됩니다"
                >
                  알림 기본값
                </Header>
              }
            >
              <SpaceBetween size="m">
                <Controller
                  control={control}
                  name="quietHoursStart"
                  render={({ field }) => (
                    <FormField
                      label="Quiet Hours 시작"
                      errorText={errors.quietHoursStart?.message}
                    >
                      <TimeInput
                        format="hh:mm"
                        value={field.value ?? ""}
                        onChange={({ detail }) => field.onChange(detail.value)}
                        onBlur={field.onBlur}
                      />
                    </FormField>
                  )}
                />
                <Controller
                  control={control}
                  name="quietHoursEnd"
                  render={({ field }) => (
                    <FormField
                      label="Quiet Hours 종료"
                      errorText={errors.quietHoursEnd?.message}
                    >
                      <TimeInput
                        format="hh:mm"
                        value={field.value ?? ""}
                        onChange={({ detail }) => field.onChange(detail.value)}
                        onBlur={field.onBlur}
                      />
                    </FormField>
                  )}
                />
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
