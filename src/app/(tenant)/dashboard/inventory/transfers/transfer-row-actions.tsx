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
import { cancelStockTransferAction } from "./actions";

export function TransferRowActions({ transferId, status }: { transferId: number; status: string }) {
  const [pending, startTransition] = useTransition();

  if (status !== "POSTED") return null;

  function handleCancel() {
    startTransition(async () => {
      const res = await cancelStockTransferAction(transferId);
      if (res?.error) toast.error(res.error);
      else toast.success("تم إلغاء التحويل وعكس أثر المخزون");
    });
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button size="sm" variant="outline" disabled={pending} />}>
        إلغاء
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>إلغاء التحويل؟</AlertDialogTitle>
          <AlertDialogDescription>
            سيتم إعادة الكميات للمخزن المصدر وخصمها من الوجهة. يبقى السجل ملغيًا للتدقيق.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>تراجع</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={handleCancel}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            {pending ? "جارٍ الإلغاء..." : "تأكيد"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
