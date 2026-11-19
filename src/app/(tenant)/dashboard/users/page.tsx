import { requireTenant } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { QuickFormDialog } from "@/components/quick-form-dialog";
import { DeleteButton } from "@/components/delete-button";
import { roleLabelAr } from "@/lib/services/users/roleLabels";
import { createUserAction, deactivateUserAction } from "./actions";
import { UserEditDialog } from "./user-edit-dialog";

export default async function UsersPage() {
  const ctx = await requireTenant();
  const { db, userId, roleId, isOwner } = ctx;

  const canView = await hasPermission({ userId, roleId, isOwner, code: "users.view" });
  if (!canView) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          ليس لديك صلاحية لعرض المستخدمين
        </CardContent>
      </Card>
    );
  }

  const canCreate = await hasPermission({ userId, roleId, isOwner, code: "users.create" });
  const canEdit = await hasPermission({ userId, roleId, isOwner, code: "users.edit" });
  const canDelete = await hasPermission({ userId, roleId, isOwner, code: "users.delete" });

  const [users, roles] = await Promise.all([
    db.user.findMany({
      orderBy: [{ isOwner: "desc" }, { name: "asc" }],
      include: { role: { select: { id: true, name: true } } },
    }),
    db.role.findMany({ orderBy: { name: "asc" } }),
  ]);

  const assignableRoles = roles.filter((r) => r.name !== "Owner");
  const roleOptions = assignableRoles.map((r) => ({
    value: String(r.id),
    label: roleLabelAr(r.name),
  }));

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>المستخدمون ({users.length})</CardTitle>
        {canCreate && (
          <QuickFormDialog
            triggerLabel="مستخدم جديد"
            title="إضافة مستخدم"
            description="سيتمكن المستخدم من تسجيل الدخول بالبريد وكلمة المرور المحددين، بصلاحيات الدور المختار."
            action={createUserAction}
            fields={[
              { type: "text", name: "name", label: "الاسم", required: true },
              { type: "email", name: "email", label: "البريد الإلكتروني", required: true },
              { type: "tel", name: "phone", label: "الهاتف (اختياري)" },
              { type: "text", name: "password", label: "كلمة المرور", required: true },
              {
                type: "select",
                name: "roleId",
                label: "الدور",
                required: true,
                options: roleOptions,
                defaultValue: roleOptions.find((r) => r.label === "مشاهد")?.value ?? roleOptions[0]?.value,
              },
            ]}
          />
        )}
      </CardHeader>
      <CardContent>
        {users.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">لا يوجد مستخدمون</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الاسم</TableHead>
                <TableHead>البريد</TableHead>
                <TableHead>الدور</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">
                    {u.name}
                    {u.isOwner && (
                      <Badge variant="secondary" className="ms-2">
                        مالك
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{u.email}</TableCell>
                  <TableCell>{u.role ? roleLabelAr(u.role.name) : "—"}</TableCell>
                  <TableCell>
                    {u.isActive ? (
                      <Badge variant="outline">نشط</Badge>
                    ) : (
                      <Badge variant="destructive">معطّل</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {canEdit && !u.isOwner && (
                        <UserEditDialog
                          userId={u.id}
                          name={u.name}
                          roleId={u.roleId}
                          isActive={u.isActive}
                          roles={roleOptions}
                        />
                      )}
                      {canDelete && !u.isOwner && u.isActive && u.id !== userId && (
                        <DeleteButton itemLabel={u.name} action={deactivateUserAction.bind(null, u.id)} />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
