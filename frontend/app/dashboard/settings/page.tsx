"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useSettings } from "@/hooks/use-settings";
import { settingsSchema, type SettingsFormValues } from "@/lib/validators";

export default function SettingsPage() {
  const { settings, isLoading, updateSettings } = useSettings();

  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      maxRetryCount: 3,
      retryDelaySeconds: 60,
      escalationThreshold: 2,
      quietHoursStart: "22:00",
      quietHoursEnd: "08:00",
    },
  });

  useEffect(() => {
    if (settings) {
      form.reset({
        maxRetryCount: settings.maxRetryCount,
        retryDelaySeconds: settings.retryDelaySeconds,
        escalationThreshold: settings.escalationThreshold,
        quietHoursStart: settings.quietHoursStart,
        quietHoursEnd: settings.quietHoursEnd,
      });
    }
  }, [settings, form]);

  const onSubmit = async (values: SettingsFormValues) => {
    try {
      await updateSettings(values);
      toast.success("설정이 저장되었습니다");
    } catch {
      toast.error("설정 저장에 실패했습니다");
    }
  };

  if (isLoading) {
    return (
      <p className="text-center py-8 text-muted-foreground">로딩 중...</p>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>콜 재시도 설정</CardTitle>
              <CardDescription>
                알람 발생 시 콜 재시도 횟수 및 간격을 설정합니다
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                control={form.control}
                name="maxRetryCount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>최대 재시도 횟수</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        {...field}
                        onChange={(e) =>
                          field.onChange(parseInt(e.target.value, 10) || 0)
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="retryDelaySeconds"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>재시도 간격 (초)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={10}
                        max={300}
                        {...field}
                        onChange={(e) =>
                          field.onChange(parseInt(e.target.value, 10) || 0)
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="escalationThreshold"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>에스컬레이션 기준 (회)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        {...field}
                        onChange={(e) =>
                          field.onChange(parseInt(e.target.value, 10) || 0)
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Amazon Connect 정보</CardTitle>
              <CardDescription>
                현재 연결된 Amazon Connect 인스턴스 정보입니다 (읽기 전용)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Instance ID</label>
                <Input
                  value={settings?.connectInstanceId ?? ""}
                  readOnly
                  className="bg-muted"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Contact Flow ID</label>
                <Input
                  value={settings?.contactFlowId ?? ""}
                  readOnly
                  className="bg-muted"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  발신 전화번호
                </label>
                <Input
                  value={settings?.sourcePhoneNumber ?? ""}
                  readOnly
                  className="bg-muted"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>알림 기본값</CardTitle>
              <CardDescription>
                Quiet Hours 동안에는 알림이 지연됩니다
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                control={form.control}
                name="quietHoursStart"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quiet Hours 시작</FormLabel>
                    <FormControl>
                      <Input type="time" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="quietHoursEnd"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quiet Hours 종료</FormLabel>
                    <FormControl>
                      <Input type="time" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <Button type="submit" className="w-full">
            저장
          </Button>
        </form>
      </Form>
    </div>
  );
}
