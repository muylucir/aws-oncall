"use client";

import { useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import { MoreHorizontal, Plus, Pencil, Trash2, Check, ChevronsUpDown, X } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useEngineers } from "@/hooks/use-engineers";
import { useTeams } from "@/hooks/use-teams";
import { engineerSchema, type EngineerFormValues } from "@/lib/validators";
import type { Engineer } from "@/lib/types";

export default function EngineersPage() {
  const { engineers, isLoading, createEngineer, updateEngineer, deleteEngineer } =
    useEngineers();
  const { teams } = useTeams();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingEng, setEditingEng] = useState<Engineer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Engineer | null>(null);
  const [teamPopoverOpen, setTeamPopoverOpen] = useState(false);

  const form = useForm<EngineerFormValues>({
    resolver: zodResolver(engineerSchema),
    defaultValues: { name: "", phoneNumber: "", email: "", teams: [] },
  });

  const openCreate = () => {
    setEditingEng(null);
    form.reset({ name: "", phoneNumber: "", email: "", teams: [] });
    setDialogOpen(true);
  };

  const openEdit = (eng: Engineer) => {
    setEditingEng(eng);
    form.reset({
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
        toast.success("엔지니어 정보가 수정되었습니다");
      } else {
        await createEngineer({
          ...values,
          teams: values.teams ?? [],
        });
        toast.success("엔지니어가 등록되었습니다");
      }
      setDialogOpen(false);
    } catch {
      toast.error("작업에 실패했습니다");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteEngineer(deleteTarget.id);
      toast.success("엔지니어가 삭제되었습니다");
    } catch {
      toast.error("삭제에 실패했습니다");
    }
    setDeleteTarget(null);
  };

  const columns: ColumnDef<Engineer>[] = [
    { accessorKey: "name", header: "이름" },
    { accessorKey: "phoneNumber", header: "전화번호" },
    { accessorKey: "email", header: "이메일" },
    {
      accessorKey: "teams",
      header: "소속팀",
      cell: ({ row }) => {
        const engineerTeams = row.original.teams;
        if (!engineerTeams || engineerTeams.length === 0) {
          return <span className="text-muted-foreground">-</span>;
        }
        return (
          <div className="flex flex-wrap gap-1">
            {engineerTeams.map((t) => (
              <Badge key={t} variant="outline">
                {t}
              </Badge>
            ))}
          </div>
        );
      },
    },
    {
      accessorKey: "active",
      header: "상태",
      cell: ({ row }) =>
        row.original.active ? (
          <Badge className="bg-green-100 text-green-800 hover:bg-green-100">활성</Badge>
        ) : (
          <Badge variant="secondary">비활성</Badge>
        ),
    },
    {
      id: "actions",
      header: "액션",
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => openEdit(row.original)}>
              <Pencil className="mr-2 h-4 w-4" />
              편집
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setDeleteTarget(row.original)}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              삭제
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const table = useReactTable({
    data: engineers,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">엔지니어 목록</h2>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          엔지니어 추가
        </Button>
      </div>

      {isLoading ? (
        <p className="text-center py-8 text-muted-foreground">로딩 중...</p>
      ) : engineers.length === 0 ? (
        <p className="text-center py-8 text-muted-foreground">
          등록된 엔지니어가 없습니다
        </p>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingEng ? "엔지니어 수정" : "엔지니어 추가"}
            </DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>이름</FormLabel>
                    <FormControl>
                      <Input placeholder="홍길동" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phoneNumber"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>전화번호</FormLabel>
                    <FormControl>
                      <Input placeholder="+821012345678" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>이메일</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="name@example.com"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="teams"
                render={({ field }) => {
                  const selectedTeams: string[] = field.value ?? [];
                  const toggleTeam = (teamName: string) => {
                    if (selectedTeams.includes(teamName)) {
                      field.onChange(selectedTeams.filter((t) => t !== teamName));
                    } else {
                      field.onChange([...selectedTeams, teamName]);
                    }
                  };
                  const removeTeam = (teamName: string) => {
                    field.onChange(selectedTeams.filter((t) => t !== teamName));
                  };
                  return (
                    <FormItem>
                      <FormLabel>소속팀</FormLabel>
                      <Popover open={teamPopoverOpen} onOpenChange={setTeamPopoverOpen}>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant="outline"
                              role="combobox"
                              type="button"
                              className="w-full justify-between"
                            >
                              {selectedTeams.length > 0
                                ? `${selectedTeams.length}개 팀 선택됨`
                                : "팀을 선택하세요"}
                              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-full p-0" align="start">
                          <div className="max-h-60 overflow-auto p-1">
                            {teams.length === 0 ? (
                              <p className="p-2 text-sm text-muted-foreground">
                                등록된 팀이 없습니다
                              </p>
                            ) : (
                              teams.map((team) => (
                                <div
                                  key={team.id}
                                  className="flex cursor-pointer items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                                  onClick={() => toggleTeam(team.name)}
                                >
                                  <div className="mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-primary">
                                    {selectedTeams.includes(team.name) && (
                                      <Check className="h-3 w-3" />
                                    )}
                                  </div>
                                  {team.name}
                                </div>
                              ))
                            )}
                          </div>
                        </PopoverContent>
                      </Popover>
                      {selectedTeams.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {selectedTeams.map((t) => (
                            <Badge key={t} variant="secondary" className="gap-1">
                              {t}
                              <button
                                type="button"
                                className="ml-0.5 rounded-full outline-none hover:bg-muted"
                                onClick={() => removeTeam(t)}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </Badge>
                          ))}
                        </div>
                      )}
                      <FormMessage />
                    </FormItem>
                  );
                }}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  취소
                </Button>
                <Button type="submit">
                  {editingEng ? "수정" : "추가"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>엔지니어 삭제 확인</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{deleteTarget?.name}&quot; 엔지니어를 삭제하시겠습니까? 이
              작업은 되돌릴 수 없습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>삭제</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
