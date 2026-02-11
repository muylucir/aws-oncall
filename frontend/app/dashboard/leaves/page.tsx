"use client";

import { useState, useEffect } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import Table from "@cloudscape-design/components/table";
import Header from "@cloudscape-design/components/header";
import Button from "@cloudscape-design/components/button";
import Modal from "@cloudscape-design/components/modal";
import FormField from "@cloudscape-design/components/form-field";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Box from "@cloudscape-design/components/box";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import DatePicker from "@cloudscape-design/components/date-picker";
import Textarea from "@cloudscape-design/components/textarea";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Form from "@cloudscape-design/components/form";

import { ConfirmModal } from "@/components/cloudscape/confirm-modal";
import { useFlash } from "@/components/cloudscape/flash-context";
import { useLeaves } from "@/hooks/use-leaves";
import { useEngineers } from "@/hooks/use-engineers";
import { leaveSchema, type LeaveFormValues } from "@/lib/validators";
import type { Leave } from "@/lib/types";

/** Convert "YYYY-MM-DD" (data model) to "YYYY/MM/DD" (Cloudscape DatePicker) */
function toCloudscapeDate(isoDate: string): string {
  return isoDate.replace(/-/g, "/");
}

/** Convert "YYYY/MM/DD" (Cloudscape DatePicker) to "YYYY-MM-DD" (data model) */
function fromCloudscapeDate(csDate: string): string {
  return csDate.replace(/\//g, "-");
}

function getStatusIndicator(startDate: string, endDate: string, today: string) {
  if (!today) return null;
  if (startDate > today) {
    return <StatusIndicator type="info">예정</StatusIndicator>;
  }
  if (endDate >= today) {
    return <StatusIndicator type="in-progress">진행중</StatusIndicator>;
  }
  return <StatusIndicator type="stopped">종료</StatusIndicator>;
}

export default function LeavesPage() {
  const { leaves, isLoading, createLeave, deleteLeave } = useLeaves();
  const { engineers } = useEngineers();
  const flash = useFlash();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Leave | null>(null);
  const [today, setToday] = useState("");
  useEffect(() => {
    setToday(new Date().toISOString().split("T")[0]);
  }, []);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LeaveFormValues>({
    resolver: zodResolver(leaveSchema),
    defaultValues: { engineerId: "", startDate: "", endDate: "", reason: "" },
  });

  const engineerOptions: SelectProps.Option[] = engineers
    .filter((e) => e.active)
    .map((eng) => ({ value: eng.id, label: eng.name }));

  const openCreate = () => {
    reset({ engineerId: "", startDate: "", endDate: "", reason: "" });
    setDialogOpen(true);
  };

  const onSubmit = async (values: LeaveFormValues) => {
    try {
      const engineer = engineers.find((e) => e.id === values.engineerId);
      await createLeave({
        engineerId: values.engineerId,
        engineerName: engineer?.name ?? "",
        startDate: values.startDate,
        endDate: values.endDate,
        reason: values.reason ?? "",
      });
      flash.success("휴가가 등록되었습니다");
      setDialogOpen(false);
    } catch {
      flash.error("휴가 등록에 실패했습니다");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const compositeId = `${deleteTarget.engineerId}::LEAVE#${deleteTarget.startDate}#${deleteTarget.id}`;
      await deleteLeave(compositeId);
      flash.success("휴가가 삭제되었습니다");
    } catch {
      flash.error("삭제에 실패했습니다");
    }
    setDeleteTarget(null);
  };

  return (
    <SpaceBetween size="l">
      <Table
        header={
          <Header
            actions={
              <Button variant="primary" onClick={openCreate}>
                휴가 등록
              </Button>
            }
          >
            휴가 목록
          </Header>
        }
        columnDefinitions={[
          {
            id: "engineerName",
            header: "엔지니어",
            cell: (item: Leave) => item.engineerName,
            sortingField: "engineerName",
          },
          {
            id: "startDate",
            header: "시작일",
            cell: (item: Leave) => item.startDate,
            sortingField: "startDate",
          },
          {
            id: "endDate",
            header: "종료일",
            cell: (item: Leave) => item.endDate,
            sortingField: "endDate",
          },
          {
            id: "reason",
            header: "사유",
            cell: (item: Leave) => item.reason,
          },
          {
            id: "status",
            header: "상태",
            cell: (item: Leave) =>
              getStatusIndicator(item.startDate, item.endDate, today),
          },
          {
            id: "actions",
            header: "액션",
            cell: (item: Leave) => (
              <Button
                variant="icon"
                iconName="remove"
                onClick={() => setDeleteTarget(item)}
              />
            ),
          },
        ]}
        items={leaves}
        loading={isLoading}
        loadingText="로딩 중..."
        empty={
          <Box textAlign="center" color="inherit" padding="l">
            <b>등록된 휴가가 없습니다</b>
          </Box>
        }
      />

      {/* Create Leave Modal */}
      <Modal
        visible={dialogOpen}
        onDismiss={() => setDialogOpen(false)}
        header="휴가 등록"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialogOpen(false)}>
                취소
              </Button>
              <Button
                variant="primary"
                onClick={() => handleSubmit(onSubmit)()}
                loading={isSubmitting}
              >
                등록
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Form>
          <SpaceBetween size="m">
            <Controller
              control={control}
              name="engineerId"
              render={({ field }) => (
                <FormField
                  label="엔지니어"
                  errorText={errors.engineerId?.message}
                >
                  <Select
                    selectedOption={
                      engineerOptions.find((o) => o.value === field.value) ??
                      null
                    }
                    onChange={({ detail }) =>
                      field.onChange(detail.selectedOption.value ?? "")
                    }
                    options={engineerOptions}
                    placeholder="엔지니어를 선택하세요"
                  />
                </FormField>
              )}
            />

            <Controller
              control={control}
              name="startDate"
              render={({ field }) => (
                <FormField
                  label="시작일"
                  errorText={errors.startDate?.message}
                >
                  <DatePicker
                    value={field.value ? toCloudscapeDate(field.value) : ""}
                    onChange={({ detail }) =>
                      field.onChange(fromCloudscapeDate(detail.value))
                    }
                    placeholder="YYYY/MM/DD"
                  />
                </FormField>
              )}
            />

            <Controller
              control={control}
              name="endDate"
              render={({ field }) => (
                <FormField
                  label="종료일"
                  errorText={errors.endDate?.message}
                >
                  <DatePicker
                    value={field.value ? toCloudscapeDate(field.value) : ""}
                    onChange={({ detail }) =>
                      field.onChange(fromCloudscapeDate(detail.value))
                    }
                    placeholder="YYYY/MM/DD"
                  />
                </FormField>
              )}
            />

            <Controller
              control={control}
              name="reason"
              render={({ field }) => (
                <FormField
                  label="사유"
                  errorText={errors.reason?.message}
                >
                  <Textarea
                    value={field.value ?? ""}
                    onChange={({ detail }) => field.onChange(detail.value)}
                    placeholder="휴가 사유를 입력하세요 (선택사항)"
                  />
                </FormField>
              )}
            />
          </SpaceBetween>
        </Form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmModal
        visible={!!deleteTarget}
        title="휴가 삭제 확인"
        description={`"${deleteTarget?.engineerName}"의 휴가 (${deleteTarget?.startDate} ~ ${deleteTarget?.endDate})를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`}
        confirmLabel="삭제"
        cancelLabel="취소"
        onConfirm={handleDelete}
        onDismiss={() => setDeleteTarget(null)}
      />
    </SpaceBetween>
  );
}
