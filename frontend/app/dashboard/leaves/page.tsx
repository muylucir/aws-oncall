"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useLeaves } from "@/hooks/use-leaves";
import { useEngineers } from "@/hooks/use-engineers";
import { leaveSchema, type LeaveFormValues } from "@/lib/validators";
import type { Leave } from "@/lib/types";

function getStatusBadge(startDate: string, endDate: string) {
  const today = new Date().toISOString().split("T")[0];
  if (startDate > today) {
    return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">예정</Badge>;
  }
  if (endDate >= today) {
    return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">진행중</Badge>;
  }
  return <Badge variant="secondary">종료</Badge>;
}

export default function LeavesPage() {
  const { leaves, isLoading, createLeave, deleteLeave } = useLeaves();
  const { engineers } = useEngineers();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Leave | null>(null);

  const form = useForm<LeaveFormValues>({
    resolver: zodResolver(leaveSchema),
    defaultValues: { engineerId: "", startDate: "", endDate: "", reason: "" },
  });

  const openCreate = () => {
    form.reset({ engineerId: "", startDate: "", endDate: "", reason: "" });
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
      toast.success("휴가가 등록되었습니다");
      setDialogOpen(false);
    } catch {
      toast.error("휴가 등록에 실패했습니다");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      // Build composite ID: engineerId::SK_suffix
      const compositeId = `${deleteTarget.engineerId}::LEAVE#${deleteTarget.startDate}#${deleteTarget.id}`;
      await deleteLeave(compositeId);
      toast.success("휴가가 삭제되었습니다");
    } catch {
      toast.error("삭제에 실패했습니다");
    }
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">휴가 목록</h2>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          휴가 등록
        </Button>
      </div>

      {isLoading ? (
        <p className="text-center py-8 text-muted-foreground">로딩 중...</p>
      ) : leaves.length === 0 ? (
        <p className="text-center py-8 text-muted-foreground">
          등록된 휴가가 없습니다
        </p>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>엔지니어</TableHead>
                <TableHead>시작일</TableHead>
                <TableHead>종료일</TableHead>
                <TableHead>사유</TableHead>
                <TableHead>상태</TableHead>
                <TableHead>액션</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leaves.map((leave) => (
                <TableRow key={leave.id}>
                  <TableCell>{leave.engineerName}</TableCell>
                  <TableCell>{leave.startDate}</TableCell>
                  <TableCell>{leave.endDate}</TableCell>
                  <TableCell>{leave.reason}</TableCell>
                  <TableCell>
                    {getStatusBadge(leave.startDate, leave.endDate)}
                  </TableCell>
                  <TableCell>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(leave)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </AlertDialogTrigger>
                    </AlertDialog>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create Leave Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>휴가 등록</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="engineerId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>엔지니어</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="엔지니어를 선택하세요" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {engineers
                          .filter((e) => e.active)
                          .map((eng) => (
                            <SelectItem key={eng.id} value={eng.id}>
                              {eng.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="startDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>시작일</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="endDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>종료일</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="reason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>사유</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="휴가 사유를 입력하세요 (선택사항)"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  취소
                </Button>
                <Button type="submit">등록</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>휴가 삭제 확인</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{deleteTarget?.engineerName}&quot;의 휴가 (
              {deleteTarget?.startDate} ~ {deleteTarget?.endDate})를
              삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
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
