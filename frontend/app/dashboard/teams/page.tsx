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
import Textarea from "@cloudscape-design/components/textarea";
import Box from "@cloudscape-design/components/box";
import Badge from "@cloudscape-design/components/badge";

import { useFlash } from "@/components/cloudscape/flash-context";
import { ConfirmModal } from "@/components/cloudscape/confirm-modal";
import { useTeams } from "@/hooks/use-teams";
import { teamSchema, type TeamFormValues } from "@/lib/validators";
import type { Team } from "@/lib/types";

export default function TeamsPage() {
  const { teams, isLoading, createTeam, updateTeam, deleteTeam } = useTeams();
  const flash = useFlash();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Team | null>(null);

  const { control, handleSubmit, reset } = useForm<TeamFormValues>({
    resolver: zodResolver(teamSchema),
    defaultValues: { name: "", description: "" },
  });

  const openCreate = () => {
    setEditingTeam(null);
    reset({ name: "", description: "" });
    setDialogOpen(true);
  };

  const openEdit = (team: Team) => {
    setEditingTeam(team);
    reset({ name: team.name, description: team.description });
    setDialogOpen(true);
  };

  const onSubmit = async (values: TeamFormValues) => {
    try {
      if (editingTeam) {
        await updateTeam(editingTeam.id, values);
        flash.success("팀이 수정되었습니다");
      } else {
        await createTeam(values);
        flash.success("팀이 생성되었습니다");
      }
      setDialogOpen(false);
    } catch {
      flash.error("작업에 실패했습니다");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteTeam(deleteTarget.id);
      flash.success("팀이 삭제되었습니다");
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
                팀 추가
              </Button>
            }
          >
            팀 목록
          </Header>
        }
        items={teams}
        loading={isLoading}
        loadingText="로딩 중..."
        empty={
          <Box textAlign="center" padding="l">
            등록된 팀이 없습니다
          </Box>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "팀 이름",
            cell: (item) => item.name,
          },
          {
            id: "description",
            header: "설명",
            cell: (item) => item.description,
          },
          {
            id: "members",
            header: "멤버",
            cell: (item) => {
              const members = item.members ?? [];
              if (members.length === 0) {
                return <span style={{ color: "#687078" }}>0명</span>;
              }
              return (
                <SpaceBetween direction="horizontal" size="xxs">
                  {members.slice(0, 3).map((m) => (
                    <Badge key={m.engineerId}>{m.engineerName}</Badge>
                  ))}
                  {members.length > 3 && (
                    <Badge color="blue">+{members.length - 3}</Badge>
                  )}
                </SpaceBetween>
              );
            },
          },
          {
            id: "currentOncall",
            header: "현재 온콜",
            cell: (item) => item.currentOncall ?? "-",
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
        header={editingTeam ? "팀 수정" : "팀 추가"}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialogOpen(false)}>
                취소
              </Button>
              <Button variant="primary" onClick={() => handleSubmit(onSubmit)()}>
                {editingTeam ? "수정" : "추가"}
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
                <FormField label="팀 이름" errorText={fieldState.error?.message}>
                  <Input
                    value={field.value}
                    onChange={({ detail }) => field.onChange(detail.value)}
                    placeholder="예: platform"
                  />
                </FormField>
              )}
            />
            <Controller
              control={control}
              name="description"
              render={({ field, fieldState }) => (
                <FormField label="설명" errorText={fieldState.error?.message}>
                  <Textarea
                    value={field.value}
                    onChange={({ detail }) => field.onChange(detail.value)}
                    placeholder="팀에 대한 설명을 입력하세요"
                  />
                </FormField>
              )}
            />
          </SpaceBetween>
        </form>
      </Modal>

      <ConfirmModal
        visible={!!deleteTarget}
        title="팀 삭제 확인"
        description={`"${deleteTarget?.name}" 팀을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`}
        confirmLabel="삭제"
        cancelLabel="취소"
        onConfirm={handleDelete}
        onDismiss={() => setDeleteTarget(null)}
      />
    </SpaceBetween>
  );
}
