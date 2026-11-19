"use client";

import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { updateUserAction } from "./actions";

type RoleOption = { value: string; label: string };

export function UserEditDialog({
  userId,
  name,
  roleId,
  isActive,
  roles,
}: {
  userId: number;
  name: string;
  roleId: number | null;
  isActive: boolean;
  roles: RoleOption[];
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(formData: FormData) {
    setError(null);
    formData.set("userId", String(userId));
    startTransition(async () => {
      const res = await updateUserAction(formData);
      if ("error" in res && res.error) {
        setError(res.error);
        return;
      }
      toast.success("تم تحديث المستخدم");
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="ghost" />}>
        <Pencil className="size-4" />
        <span className="sr-only">تعديل</span>
      </DialogTrigger>
      <DialogContent>
        <form action={handleSubmit}>
          <DialogHeader>
            <DialogTitle>تعديل المستخدم</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`name-${userId}`}>الاسم</Label>
              <Input id={`name-${userId}`} name="name" defaultValue={name} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`role-${userId}`}>الدور</Label>
              <Select name="roleId" defaultValue={roleId ? String(roleId) : undefined} items={roles}>
                <SelectTrigger id={`role-${userId}`}>
                  <SelectValue placeholder="اختر الدور" />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`active-${userId}`}>الحالة</Label>
              <Select
                name="isActive"
                defaultValue={isActive ? "true" : "false"}
                items={[
                  { value: "true", label: "نشط" },
                  { value: "false", label: "معطّل" },
                ]}
              >
                <SelectTrigger id={`active-${userId}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">نشط</SelectItem>
                  <SelectItem value="false">معطّل</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "جارٍ الحفظ..." : "حفظ"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
