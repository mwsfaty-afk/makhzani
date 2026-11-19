"use client";

import { useTransition } from "react";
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
import { deleteOrCancelStockTakeAction } from "../actions";

export function StockTakeActions({ stockTakeId, status }: { stockTakeId: number; status: string }) {
  const [pending, startTransition] = useTransition();

  if (status === "CANCELLED") return null;

  function handle() {
    startTransition(async () => {
      const res = await deleteOrCancelStockTakeAction(stockTakeId);
      if (res?.error) toast.error(res.error);
      else toast.success(status === "DRAFT" ? "تم حذف مسودة الجرد" : "تم إلغاء الجرد وعكس أثره");
    });
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" disabled={pending} />}>
        {status === "DRAFT" ? "حذف المسودة" : "إلغاء / حذف"}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{status === "DRAFT" ? "حذف مسودة الجرد؟" : "إلغاء الجرد المعتمد؟"}</AlertDialogTitle>
          <AlertDialogDescription>
            {status === "DRAFT"
              ? "سيُحذف الجرد بلا أثر على المخزون."
              : "سيتم عكس فروق الجرد على المخزون، ويبقى السجل ملغيًا للتدقيق."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>تراجع</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={handle}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            {pending ? "جارٍ التنفيذ..." : "تأكيد"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
