"use client";

import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import Table from "@cloudscape-design/components/table";
import Header from "@cloudscape-design/components/header";
import Button from "@cloudscape-design/components/button";
import SpaceBetween from "@cloudscape-design/components/space-between";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Modal from "@cloudscape-design/components/modal";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Multiselect from "@cloudscape-design/components/multiselect";
import Box from "@cloudscape-design/components/box";
import Badge from "@cloudscape-design/components/badge";
import StatusIndicator from "@cloudscape-design/components/status-indicator";

import { useFlash } from "@/components/cloudscape/flash-context";
import { ConfirmModal } from "@/components/cloudscape/confirm-modal";
import { useEngineers } from "@/hooks/use-engineers";
import { useTeams } from "@/hooks/use-teams";
import { engineerSchema, type EngineerFormValues } from "@/lib/validators";
import type { Engineer } from "@/lib/types";

export default function EngineersPage() {
  const { engineers, isLoading, createEngineer, updateEngineer, deleteEngineer } =
    useEngineers();
  const { teams } = useTeams();
  const flash = useFlash();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingEng, setEditingEng] = useState<Engineer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Engineer | null>(null);

  const { control, handleSubmit, reset } = useForm<EngineerFormValues>({
    resolver: zodResolver(engineerSchema),
    defaultValues: { name: "", phoneNumber: "", email: "", teams: [] },
  });

  const openCreate = () => {
    setEditingEng(null);
    reset({ name: "", phoneNumber: "", email: "", teams: [] });
    setDialogOpen(true);
  };

  const openEdit = (eng: Engineer) => {
    setEditingEng(eng);
    reset({
      name: eng.name,
      phoneNumber: eng.phoneNumber,
      email: eng.email,
      teams: eng.teams,
    });
    setDialogOpen(true);
  };

  const onSubmit = async (values: EngineerFormValues) => {
    try {
      if (editingEng) {
        await updateEngineer(editingEng.id, {
          ...values,
          teams: values.teams ?? [],
        });
        flash.success("엔지니어 정보가 수정되었습니다");
      } else {
        await createEngineer({
          ...values,
          teams: values.teams ?? [],
        });
        flash.success("엔지니어가 등록되었습니다");
      }
      setDialogOpen(false);
    } catch {
      flash.error("작업에 실패했습니다");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteEngineer(deleteTarget.id);
      flash.success("엔지니어가 삭제되었습니다");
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
                엔지니어 추가
              </Button>
            }
          >
            엔지니어 목록
          </Header>
        }
        items={engineers}
        loading={isLoading}
        loadingText="로딩 중..."
        empty={
          <Box textAlign="center" padding="l">
            등록된 엔지니어가 없습니다
          </Box>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "이름",
            cell: (item) => item.name,
          },
          {
            id: "phoneNumber",
            header: "전화번호",
            cell: (item) => item.phoneNumber,
          },
          {
            id: "email",
            header: "이메일",
            cell: (item) => item.email,
          },
          {
            id: "teams",
            header: "소속팀",
            cell: (item) => {
              const engineerTeams = item.teams;
              if (!engineerTeams || engineerTeams.length === 0) {
                return <span style={{ color: "#687078" }}>-</span>;
              }
              return (
                <SpaceBetween direction="horizontal" size="xxs">
                  {engineerTeams.map((t) => (
                    <Badge key={t}>{t}</Badge>
                  ))}
                </SpaceBetween>
              );
            },
          },
          {
            id: "active",
            header: "상태",
            cell: (item) =>
              item.active ? (
                <StatusIndicator type="success">활성</StatusIndicator>
              ) : (
                <StatusIndicator type="stopped">비활성</StatusIndicator>
              ),
          },
          {
            id: "actions",
            header: "액션",
            cell: (item) => (
              <ButtonDropdown
                variant="inline-icon"
                items={[
                  { id: "edit", text: "편집" },
                  { id: "delete", text: "삭제" },
                ]}
                onItemClick={({ detail }) => {
                  if (detail.id === "edit") {
                    openEdit(item);
                  } else if (detail.id === "delete") {
                    setDeleteTarget(item);
                  }
                }}
              />
            ),
          },
        ]}
      />

      <Modal
        visible={dialogOpen}
        onDismiss={() => setDialogOpen(false)}
        header={editingEng ? "엔지니어 수정" : "엔지니어 추가"}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialogOpen(false)}>
                취소
              </Button>
              <Button variant="primary" onClick={() => handleSubmit(onSubmit)()}>
                {editingEng ? "수정" : "추가"}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <form onSubmit={handleSubmit(onSubmit)}>
          <SpaceBetween size="m">
            <Controller
              control={control}
              name="name"
              render={({ field, fieldState }) => (
                <FormField label="이름" errorText={fieldState.error?.message}>
                  <Input
                    value={field.value}
                    onChange={({ detail }) => field.onChange(detail.value)}
                    placeholder="홍길동"
                  />
                </FormField>
              )}
            />
            <Controller
              control={control}
              name="phoneNumber"
              render={({ field, fieldState }) => (
                <FormField label="전화번호" errorText={fieldState.error?.message}>
                  <Input
                    value={field.value}
                    onChange={({ detail }) => field.onChange(detail.value)}
                    placeholder="+821012345678"
                  />
                </FormField>
              )}
            />
            <Controller
              control={control}
              name="email"
              render={({ field, fieldState }) => (
                <FormField label="이메일" errorText={fieldState.error?.message}>
                  <Input
                    value={field.value}
                    onChange={({ detail }) => field.onChange(detail.value)}
                    placeholder="name@example.com"
                    inputMode="email"
                  />
                </FormField>
              )}
            />
            <Controller
              control={control}
              name="teams"
              render={({ field, fieldState }) => (
                <FormField label="소속팀" errorText={fieldState.error?.message}>
                  <Multiselect
                    selectedOptions={(field.value ?? []).map((t: string) => ({
                      value: t,
                      label: t,
                    }))}
                    options={teams.map((t) => ({ value: t.name, label: t.name }))}
                    onChange={({ detail }) =>
                      field.onChange(
                        detail.selectedOptions.map((o) => o.value!)
                      )
                    }
                    placeholder="팀을 선택하세요"
                  />
                </FormField>
              )}
            />
          </SpaceBetween>
        </form>
      </Modal>

      <ConfirmModal
        visible={!!deleteTarget}
        title="엔지니어 삭제 확인"
        description={`"${deleteTarget?.name}" 엔지니어를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`}
        confirmLabel="삭제"
        cancelLabel="취소"
        onConfirm={handleDelete}
        onDismiss={() => setDeleteTarget(null)}
      />
    </SpaceBetween>
  );
}
