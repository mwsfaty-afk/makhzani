"use client";

import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { postStockOrderAction, deleteOrCancelStockOrderAction } from "../actions";

export function StockOrderStatusActions({ orderId, status }: { orderId: number; status: string }) {
  const [pending, startTransition] = useTransition();

  function handlePost() {
    startTransition(async () => {
      const res = await postStockOrderAction(orderId);
      if (res?.error) toast.error(res.error);
      else toast.success("تم اعتماد الأمر — تم تحديث المخزون فعليًا");
    });
  }

  function handleDeleteOrCancel() {
    startTransition(async () => {
      const res = await deleteOrCancelStockOrderAction(orderId);
      if (res?.error) toast.error(res.error);
      else toast.success(status === "DRAFT" ? "تم حذف المسودة" : "تم إلغاء الأمر وعكس أثر المخزون");
    });
  }

  if (status === "CANCELLED") return null;

  return (
    <div className="flex items-center gap-2">
      {(status === "DRAFT" || status === "POSTED") && (
        <Button variant="outline" render={<Link href={`/dashboard/inventory/stock-orders/${orderId}/edit`} />}>
          تعديل
        </Button>
      )}
      {status === "DRAFT" && (
        <Button onClick={handlePost} disabled={pending}>
          {pending ? "جارٍ الاعتماد..." : "اعتماد الأمر"}
        </Button>
      )}
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="outline" disabled={pending} />}>
          {status === "DRAFT" ? "حذف المسودة" : "إلغاء / حذف"}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{status === "DRAFT" ? "حذف مسودة الأمر؟" : "إلغاء الأمر المعتمد؟"}</AlertDialogTitle>
            <AlertDialogDescription>
              {status === "DRAFT"
                ? "لا يوجد أثر على المخزون بعد — سيُحذف نهائيًا."
                : "سيتم عكس أثر الأمر على المخزون، ويبقى السجل ملغيًا للتدقيق."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>تراجع</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={handleDeleteOrCancel}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {pending ? "جارٍ التنفيذ..." : "تأكيد"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
