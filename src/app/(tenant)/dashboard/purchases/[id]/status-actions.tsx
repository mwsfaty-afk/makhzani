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
import { postPurchaseAction, deleteOrCancelPurchaseAction } from "../actions";

export function PurchaseStatusActions({ purchaseId, status }: { purchaseId: number; status: string }) {
  const [pending, startTransition] = useTransition();

  function handlePost() {
    startTransition(async () => {
      const res = await postPurchaseAction(purchaseId);
      if (res?.error) toast.error(res.error);
      else toast.success("تم اعتماد الفاتورة — تم تحديث المخزون ورصيد المورد");
    });
  }

  function handleDeleteOrCancel() {
    startTransition(async () => {
      const res = await deleteOrCancelPurchaseAction(purchaseId);
      if (res?.error) toast.error(res.error);
      else toast.success(status === "DRAFT" ? "تم حذف المسودة" : "تم إلغاء الفاتورة وعكس أثرها");
    });
  }

  if (status === "CANCELLED") return null;

  return (
    <div className="flex items-center gap-2">
      {(status === "DRAFT" || status === "POSTED") && (
        <Button variant="outline" render={<Link href={`/dashboard/purchases/${purchaseId}/edit`} />}>
          تعديل
        </Button>
      )}
      {status === "DRAFT" && (
        <Button onClick={handlePost} disabled={pending}>
          {pending ? "جارٍ الاعتماد..." : "اعتماد الفاتورة"}
        </Button>
      )}
      {status === "POSTED" && (
        <Button variant="outline" render={<Link href={`/dashboard/purchases/${purchaseId}/return`} />}>
          إرجاع
        </Button>
      )}
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="outline" disabled={pending} />}>
          {status === "DRAFT" ? "حذف" : "إلغاء / حذف"}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{status === "DRAFT" ? "حذف المسودة؟" : "إلغاء فاتورة الشراء؟"}</AlertDialogTitle>
            <AlertDialogDescription>
              {status === "DRAFT"
                ? "سيتم حذف المسودة نهائيًا بلا أثر على المخزون."
                : "سيتم عكس أثرها بالكامل على المخزون ورصيد المورد والخزينة. يبقى السجل ملغيًا للتدقيق."}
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
