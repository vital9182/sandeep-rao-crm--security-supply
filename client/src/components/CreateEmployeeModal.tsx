import { ROLES, ROLE_LABELS, perms } from "@shared/roles";
import { useAuth } from "@/lib/auth";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { useCreateEmployee } from "@/lib/queries";
import { Loader2 } from "lucide-react";

export function CreateEmployeeModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [userType, setUserType] = useState("employee");
  const [error, setError] = useState("");
  const { user } = useAuth();
  // Only a founder can add another founder
  const roles = ROLES.filter((r) => r !== "founder" || perms.isFounder(user));

  const { mutate: createEmployee, isPending } = useCreateEmployee();

  const handleCreate = () => {
    if (!firstName.trim()) return setError("Enter the first name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter their email address. They sign in with it.");
    setError("");

    createEmployee(
      { firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), userType },
      {
        onError: (e: Error) => setError(e.message),
        onSuccess: () => {
          onOpenChange(false);
          setFirstName("");
          setLastName("");
          setEmail("");
          setUserType("employee");
        }
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px] macos-card border-none bg-white/80 dark:bg-white/[0.1] backdrop-blur-xl">
        <DialogHeader>
          <DialogTitle>Add Team Member</DialogTitle>
          <DialogDescription>
            Add them here so they can sign in to the CRM with this email.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="member-first">First Name *</Label>
            <Input 
              id="member-first"
              value={firstName} 
              onChange={(e) => setFirstName(e.target.value)} 
              placeholder="e.g. John"
              className="bg-white/60 dark:bg-white/[0.08]"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="member-last">Last Name (optional)</Label>
            <Input 
              id="member-last"
              value={lastName} 
              onChange={(e) => setLastName(e.target.value)} 
              placeholder="e.g. Doe"
              className="bg-white/60 dark:bg-white/[0.08]"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="member-email">Email *</Label>
            <Input 
              id="member-email"
              type="email"
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              placeholder="e.g. john@example.com"
              className="bg-white/60 dark:bg-white/[0.08]"
            />
          </div>
          <div className="grid gap-2">
            <Label>Role</Label>
            <Select value={userType} onValueChange={setUserType}>
              <SelectTrigger className="bg-white/60 dark:bg-white/[0.08]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-300" data-testid="member-error">{error}</p>}
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isPending} data-testid="member-submit">
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Add Member
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
