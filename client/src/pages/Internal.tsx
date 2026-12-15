import { ROLES, ROLE_LABELS, roleOf, perms } from "@shared/roles";
import { TEAMS } from "@shared/teams";
import { WORK_PATTERNS } from "@shared/schedule";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { userFullName } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useUsers,
  useUpdateUser,
  useDeleteUser,
  useFounderInvestments,
  useCreateFounderInvestment,
  useDeleteFounderInvestment,
  useActivityLog,
  useInternalDocuments,
  useCreateInternalDocument,
  useDeleteInternalDocument,
  useUpdateFounderInvestment,
  useUpdateInternalDocument
} from "@/lib/queries";
import { useAuth } from "@/lib/auth";
import { CreateEmployeeModal } from "@/components/CreateEmployeeModal";
import { useToast } from "@/hooks/use-toast";
import {
  Users,
  IndianRupee,
  Plus,
  Loader2,
  PieChart,
  TrendingUp,
  Building2,
  Trash2,
  FileText,
  Calendar,
  Shield,
  User as UserIcon,
  FolderOpen,
  Upload,
  Link as LinkIcon,
  Download,
  ExternalLink,
  Pencil,
} from "lucide-react";
import { PieChart as RechartsPieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from "recharts";
import { format } from "date-fns";
import type { User, FounderInvestment, ActivityLog, InternalDocument } from "@shared/schema";
import { Textarea } from "@/components/ui/textarea";

export default function Internal() {
  const { user: currentUser } = useAuth();
  const { data: users = [], isLoading: isLoadingUsers } = useUsers() as { data: User[], isLoading: boolean };
  const { data: investments = [], isLoading: isLoadingInvestments } = useFounderInvestments() as { data: FounderInvestment[], isLoading: boolean };
  const { data: activityLog = [], isLoading: isLoadingActivity } = useActivityLog(20) as { data: ActivityLog[], isLoading: boolean };
  const { data: documents = [], isLoading: isLoadingDocuments } = useInternalDocuments() as { data: InternalDocument[], isLoading: boolean };

  const isCoFounder = perms.manageInternal(currentUser);

  if (!isCoFounder) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
        <Shield className="h-16 w-16 text-muted-foreground/50" />
        <h2 className="text-2xl font-semibold text-foreground">Access Restricted</h2>
        <p className="text-muted-foreground text-center max-w-md">
          This internal dashboard is for founders, the Chief of Staff and accountants. Please contact a founder if you believe you should have access.
        </p>
      </div>
    );
  }

  if (isLoadingUsers || isLoadingInvestments || isLoadingActivity || isLoadingDocuments) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const coFounders = users.filter(u => roleOf(u) === 'founder');
  const employees = users.filter(u => roleOf(u) !== 'founder');

  const totalInvestment = investments.reduce((acc, inv) => acc + Number(inv.amount || 0), 0);
  const totalShareholding = coFounders.reduce((acc, u) => acc + Number(u.shareholdingPercent || 0), 0);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Internal Dashboard</h1>
        <p className="text-muted-foreground">Founder-exclusive view of team, investments, and shareholding.</p>
      </div>

      <div className="grid grid-cols-1 [&>*]:min-w-0 gap-6 md:grid-cols-3">
        <Card className="macos-card border-none" data-testid="stat-card-team">
          <CardContent className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="p-3 rounded-xl bg-blue-100/50 dark:bg-blue-500/20">
                <Users className="h-6 w-6 text-blue-600 dark:text-blue-300" />
              </div>
            </div>
            <div>
              <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Team Size</h3>
              <div className="text-2xl font-bold tracking-tight text-foreground">{users.length}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {ROLES.map((r) => `${users.filter(u => roleOf(u) === r).length} ${ROLE_LABELS[r]}`).join(', ')}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="macos-card border-none" data-testid="stat-card-investment">
          <CardContent className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="p-3 rounded-xl bg-green-100/50 dark:bg-green-500/20">
                <IndianRupee className="h-6 w-6 text-green-600 dark:text-green-300" />
              </div>
            </div>
            <div>
              <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Investment</h3>
              <div className="text-2xl font-bold tracking-tight text-foreground">₹{totalInvestment.toLocaleString('en-IN')}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {investments.length} investment record{investments.length !== 1 ? 's' : ''}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="macos-card border-none" data-testid="stat-card-shareholding">
          <CardContent className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="p-3 rounded-xl bg-purple-100/50 dark:bg-purple-500/20">
                <PieChart className="h-6 w-6 text-purple-600 dark:text-purple-300" />
              </div>
            </div>
            <div>
              <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Shareholding Allocated</h3>
              <div className="text-2xl font-bold tracking-tight text-foreground">{totalShareholding.toFixed(1)}%</div>
              <p className="text-xs text-muted-foreground mt-1">
                {(100 - totalShareholding).toFixed(1)}% unallocated
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="team" className="space-y-6">
        <TabsList className="macos-card border-none p-1 w-full">
          <TabsTrigger value="team" data-testid="tab-team" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Users className="h-4 w-4 mr-2" />
            Team
          </TabsTrigger>
          <TabsTrigger value="investments" data-testid="tab-investments" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <IndianRupee className="h-4 w-4 mr-2" />
            Investments
          </TabsTrigger>
          <TabsTrigger value="shareholding" data-testid="tab-shareholding" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <PieChart className="h-4 w-4 mr-2" />
            Shareholding
          </TabsTrigger>
          <TabsTrigger value="activity" data-testid="tab-activity" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <TrendingUp className="h-4 w-4 mr-2" />
            Activity
          </TabsTrigger>
          <TabsTrigger value="documents" data-testid="tab-documents" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <FolderOpen className="h-4 w-4 mr-2" />
            Documents
          </TabsTrigger>
        </TabsList>

        <TabsContent value="team" className="space-y-6">
          <TeamSection users={users} coFounders={coFounders} employees={employees} />
        </TabsContent>

        <TabsContent value="investments" className="space-y-6">
          <InvestmentsSection investments={investments} users={users} />
        </TabsContent>

        <TabsContent value="shareholding" className="space-y-6">
          <ShareholdingSection coFounders={coFounders} totalShareholding={totalShareholding} />
        </TabsContent>

        <TabsContent value="activity" className="space-y-6">
          <ActivitySection activityLog={activityLog} users={users} />
        </TabsContent>

        <TabsContent value="documents" className="space-y-6">
          <DocumentsSection documents={documents} users={users} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function TeamSection({ users, coFounders, employees }: { users: User[], coFounders: User[], employees: User[] }) {
  const { user: me } = useAuth();
  const canManage = perms.manageTeam(me);
  const [isAddingUser, setIsAddingUser] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Building2 className="h-5 w-5 text-primary" />
          Founders ({coFounders.length})
        </h3>
        {canManage && (
          <Button size="sm" onClick={() => setIsAddingUser(true)} data-testid="add-member">
            <Plus className="h-4 w-4 mr-2" />
            Add Team Member
          </Button>
        )}
        <CreateEmployeeModal open={isAddingUser} onOpenChange={setIsAddingUser} />
      </div>
      <div>
        <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {coFounders.map(user => (
            <Card key={user.id} className="macos-card border-none" data-testid={`user-card-${user.id}`}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <Avatar className="h-12 w-12">
                    <AvatarImage src={user.profileImageUrl || undefined} />
                    <AvatarFallback>{user.firstName?.charAt(0) || 'U'}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="font-semibold text-foreground truncate">{user.firstName} {user.lastName}</h4>
                      <Badge variant="secondary" className="bg-primary/10 text-primary text-xs">Founder</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground truncate">{user.email}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <Badge variant="outline" className="text-xs">
                        {Number(user.shareholdingPercent || 0).toFixed(1)}% equity
                      </Badge>
                    </div>
                  </div>
                </div>
                <MemberActions member={user} />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <UserIcon className="h-5 w-5 text-muted-foreground" />
          Employees ({employees.length})
        </h3>
        {employees.length === 0 ? (
          <Card className="macos-card border-none">
            <CardContent className="p-6 sm:p-8 text-center text-muted-foreground">
              No employees registered yet. New team members will appear here after they sign in.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {employees.map(user => (
              <Card key={user.id} className="macos-card border-none" data-testid={`user-card-${user.id}`}>
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <Avatar className="h-12 w-12">
                      <AvatarImage src={user.profileImageUrl || undefined} />
                      <AvatarFallback>{user.firstName?.charAt(0) || 'U'}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold text-foreground truncate">{user.firstName} {user.lastName}</h4>
                      <p className="text-sm text-muted-foreground truncate">{user.email}</p>
                      <Badge variant="outline" className="text-xs mt-2">
                        {ROLE_LABELS[roleOf(user)]}
                      </Badge>
                    </div>
                  </div>
                  <MemberActions member={user} />
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Edit / remove one person. Only what this viewer may actually do is shown. */
function MemberActions({ member }: { member: User }) {
  const { user: me } = useAuth();
  const iAmFounder = perms.isFounder(me);
  // Founders and the chief of staff manage the team; only a founder may change or remove a founder
  const canEdit = perms.manageTeam(me) && (iAmFounder || roleOf(member) !== 'founder');
  const canRemove = canEdit && member.id !== me?.id;
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const [isEditing, setIsEditing] = useState(false);
  const [userType, setUserType] = useState<string>('');
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editTeam, setEditTeam] = useState('none');
  const [editPattern, setEditPattern] = useState('mon-sat');
  const [shareholding, setShareholding] = useState<string>('');
  const [deskAccess, setDeskAccess] = useState(false);

  if (!canEdit) return null;

  const openEdit = () => {
    setUserType(roleOf(member));
    setEditFirstName(member.firstName || '');
    setEditLastName(member.lastName || '');
    setEditTeam((member as any).team || 'none');
    setEditPattern((member as any).workPattern || 'mon-sat');
    setShareholding(member.shareholdingPercent?.toString() || '0');
    setDeskAccess(!!(member as any).leadDeskAccess);
    setIsEditing(true);
  };

  const handleSave = () => {
    updateUser.mutate({
      id: member.id,
      data: {
        firstName: editFirstName.trim() || member.firstName,
        lastName: editLastName.trim(),
        team: editTeam === 'none' ? null : editTeam,
        workPattern: editPattern,
        userType,
        leadDeskAccess: deskAccess,
        // The server refuses shareholding from anyone but a founder, so it is only sent by one
        ...(iAmFounder ? { shareholdingPercent: shareholding.trim() || '0' } : {}),
      }
    }, {
      onSuccess: () => setIsEditing(false),
    });
  };

  return (
    <div className="flex items-center gap-2 mt-3">
      <Button variant="ghost" size="sm" className="w-full mt-3" onClick={openEdit} data-testid={`edit-user-${member.id}`}>
        Edit
      </Button>
      <Dialog open={isEditing} onOpenChange={setIsEditing}>
        <DialogContent className="macos-panel">
          <DialogHeader>
            <DialogTitle>Edit Team Member</DialogTitle>
            <DialogDescription>Update the details for {userFullName(member)}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>First name</Label>
                <Input value={editFirstName} onChange={e => setEditFirstName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Last name</Label>
                <Input value={editLastName} onChange={e => setEditLastName(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Team</Label>
              <Select value={editTeam} onValueChange={setEditTeam}>
                <SelectTrigger data-testid="edit-team"><SelectValue placeholder="Choose a team" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No team</SelectItem>
                  {TEAMS.map((t) => (<SelectItem key={t} value={t}>{t}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Working days</Label>
              <Select value={editPattern} onValueChange={setEditPattern}>
                <SelectTrigger data-testid="edit-pattern"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(WORK_PATTERNS).map(([k, v]) => (<SelectItem key={k} value={k}>{v.label}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={userType} onValueChange={setUserType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.filter((r) => r !== 'founder' || iAmFounder).map((r) => (
                    <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!perms.leadDeskAccess({ userType, team: editTeam === 'none' ? null : editTeam } as any) || deskAccess ? (
              <label className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer" data-testid="desk-access">
                <input type="checkbox" className="h-4 w-4 mt-0.5 accent-primary" checked={deskAccess} onChange={(e) => setDeskAccess(e.target.checked)} />
                <span className="text-sm"><b>Lead Desk access</b><br /><span className="text-muted-foreground">Can see every lead, call and log. Founders, the Chief of Staff and the Sales team lead always have it.</span></span>
              </label>
            ) : (
              <p className="text-xs text-muted-foreground rounded-lg border p-3">Lead Desk access: always on for this role.</p>
            )}
            {iAmFounder && (
              <div className="space-y-2">
                <Label>Shareholding (%)</Label>
                <Input
                  type="number"
                  value={shareholding}
                  onChange={e => setShareholding(e.target.value)}
                  min="0"
                  max="100"
                  step="0.1"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button onClick={handleSave} disabled={updateUser.isPending} data-testid="save-member">
              {updateUser.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canRemove && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Remove team member" className="mt-3 shrink-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
              <Trash2 className="h-4 w-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className="macos-panel">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {member.firstName}?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently remove {userFullName(member)} from the CRM. All their activity logs will be deleted, and any assigned tasks or clients will be unassigned.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => deleteUser.mutate(member.id)} className="bg-red-500 hover:bg-red-600 text-white">
                {deleteUser.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Delete'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

function InvestmentsSection({ investments, users }: { investments: FounderInvestment[], users: User[] }) {
  const createInvestment = useCreateFounderInvestment();
  const deleteInvestment = useDeleteFounderInvestment();
  const [isAddingInvestment, setIsAddingInvestment] = useState(false);
  const [newInvestment, setNewInvestment] = useState({
    userId: '',
    amount: '',
    description: '',
    investedOn: format(new Date(), 'yyyy-MM-dd'),
  });

  const coFounders = users.filter(u => roleOf(u) === 'founder');

  const handleCreateInvestment = () => {
    if (!newInvestment.userId || !newInvestment.amount) return;
    createInvestment.mutate(newInvestment, {
      onSuccess: () => {
        setIsAddingInvestment(false);
        setNewInvestment({
          userId: '',
          amount: '',
          description: '',
          investedOn: format(new Date(), 'yyyy-MM-dd'),
        });
      },
    });
  };

  const getUserName = (userId: string) => {
    const user = users.find(u => u.id === userId);
    return user ? userFullName(user) || 'Unknown' : 'Unknown';
  };

  const investmentsByUser = coFounders.map(user => ({
    user,
    total: investments
      .filter(inv => inv.userId === user.id)
      .reduce((acc, inv) => acc + Number(inv.amount || 0), 0),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Investment Records</h3>
        <Dialog open={isAddingInvestment} onOpenChange={setIsAddingInvestment}>
          <DialogTrigger asChild>
            <Button data-testid="add-investment-button">
              <Plus className="h-4 w-4 mr-2" />
              Add Investment
            </Button>
          </DialogTrigger>
          <DialogContent className="macos-panel">
            <DialogHeader>
              <DialogTitle>Add Investment</DialogTitle>
              <DialogDescription>Record a new investment from a founder.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <p className="text-xs text-muted-foreground">Choose the founder and enter the amount.</p>
              <div className="space-y-2">
                <Label>Founder</Label>
                <Select value={newInvestment.userId} onValueChange={v => setNewInvestment({ ...newInvestment, userId: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select founder" />
                  </SelectTrigger>
                  <SelectContent>
                    {coFounders.map(user => (
                      <SelectItem key={user.id} value={user.id}>{user.firstName} {user.lastName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Amount (₹)</Label>
                <Input
                  type="number"
                  value={newInvestment.amount}
                  onChange={e => setNewInvestment({ ...newInvestment, amount: e.target.value })}
                  placeholder="100000"
                />
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <Input
                  value={newInvestment.description}
                  onChange={e => setNewInvestment({ ...newInvestment, description: e.target.value })}
                  placeholder="Seed funding round 1"
                />
              </div>
              <div className="space-y-2">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={newInvestment.investedOn}
                  onChange={e => setNewInvestment({ ...newInvestment, investedOn: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsAddingInvestment(false)}>Cancel</Button>
              <Button onClick={handleCreateInvestment} disabled={!newInvestment.userId || !newInvestment.amount || createInvestment.isPending}>
                {createInvestment.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Add Investment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 md:grid-cols-2">
        {investmentsByUser.map(({ user, total }) => (
          <Card key={user.id} className="macos-card border-none">
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <Avatar className="h-10 w-10">
                  <AvatarImage src={user.profileImageUrl || undefined} />
                  <AvatarFallback>{user.firstName?.charAt(0) || 'U'}</AvatarFallback>
                </Avatar>
                <div>
                  <h4 className="font-semibold">{user.firstName} {user.lastName}</h4>
                  <p className="text-xl font-bold text-green-600 dark:text-green-300">₹{total.toLocaleString('en-IN')}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="macos-card border-none">
        <CardHeader>
          <CardTitle className="text-base">All Investments</CardTitle>
        </CardHeader>
        <CardContent>
          {investments.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No investments recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {investments.map(inv => (
                <div
                  key={inv.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-muted/30"
                  data-testid={`investment-row-${inv.id}`}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-green-100/50 dark:bg-green-500/20">
                      <IndianRupee className="h-4 w-4 text-green-600 dark:text-green-300" />
                    </div>
                    <div>
                      <p className="font-medium">{getUserName(inv.userId)}</p>
                      <p className="text-sm text-muted-foreground">{inv.description || 'Investment'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="font-semibold text-green-600 dark:text-green-300">₹{Number(inv.amount).toLocaleString('en-IN')}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {format(new Date(inv.investedOn), 'MMM d, yyyy')}
                      </p>
                    </div>
                    {inv.fileName && (
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <FileText className="h-4 w-4" />
                      </Button>
                    )}
                    <EditInvestmentButton investment={inv} />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10"
                      onClick={() => { if (window.confirm("Delete this investment record? This cannot be undone.")) deleteInvestment.mutate(inv.id); }}
                      aria-label="Delete investment"
                      data-testid={`delete-investment-${inv.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ShareholdingSection({ coFounders, totalShareholding }: { coFounders: User[], totalShareholding: number }) {
  const COLORS = ['hsl(var(--primary))', '#f97316', '#22c55e', '#8b5cf6', '#06b6d4', '#ec4899'];

  const shareholdingData = [
    ...coFounders.map((user, index) => ({
      name: userFullName(user),
      value: Number(user.shareholdingPercent || 0),
      color: COLORS[index % COLORS.length],
    })),
    {
      name: 'Unallocated',
      value: Math.max(0, 100 - totalShareholding),
      color: '#e5e7eb',
    }
  ].filter(item => item.value > 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 [&>*]:min-w-0 gap-6 lg:grid-cols-2">
        <Card className="macos-card border-none">
          <CardHeader>
            <CardTitle>Equity Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <RechartsPieChart>
                  <Pie
                    data={shareholdingData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    paddingAngle={2}
                    dataKey="value"
                    label={({ name, value }) => `${name}: ${value.toFixed(1)}%`}
                    labelLine={false}
                  >
                    {shareholdingData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number) => [`${value.toFixed(1)}%`, 'Share']}
                  />
                  <Legend />
                </RechartsPieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="macos-card border-none">
          <CardHeader>
            <CardTitle>Shareholding Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {coFounders.map((user, index) => (
              <div key={user.id} className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: COLORS[index % COLORS.length] }}
                    />
                    <span className="font-medium">{user.firstName} {user.lastName}</span>
                  </div>
                  <span className="font-semibold">{Number(user.shareholdingPercent || 0).toFixed(1)}%</span>
                </div>
                <Progress value={Number(user.shareholdingPercent || 0)} className="h-2" />
              </div>
            ))}
            <div className="pt-4 border-t">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-muted" />
                  <span className="font-medium text-muted-foreground">Unallocated</span>
                </div>
                <span className="font-semibold text-muted-foreground">{(100 - totalShareholding).toFixed(1)}%</span>
              </div>
              <Progress value={100 - totalShareholding} className="h-2 mt-2" />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ActivitySection({ activityLog, users }: { activityLog: ActivityLog[], users: User[] }) {
  const getUserName = (userId: string) => {
    const user = users.find(u => u.id === userId);
    return user ? userFullName(user) || 'Unknown User' : 'Unknown User';
  };

  const getActionColor = (action: string) => {
    switch (action) {
      case 'created': return 'bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-300';
      case 'updated': return 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300';
      case 'deleted': return 'bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300';
      default: return 'bg-muted text-foreground/80';
    }
  };

  return (
    <Card className="macos-card border-none">
      <CardHeader>
        <CardTitle>Team Activity</CardTitle>
      </CardHeader>
      <CardContent>
        {activityLog.length === 0 ? (
          <p className="text-center text-muted-foreground py-8">No activity recorded yet.</p>
        ) : (
          <div className="space-y-4">
            {activityLog.map(log => (
              <div
                key={log.id}
                className="flex items-start gap-3 p-3 rounded-lg bg-muted/30"
                data-testid={`activity-row-${log.id}`}
              >
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="text-xs">
                    {getUserName(log.userId).charAt(0)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{getUserName(log.userId)}</span>
                    <Badge className={`text-xs ${getActionColor(log.action)}`}>{log.action}</Badge>
                    <Badge variant="outline" className="text-xs">{log.entityType}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">{log.details}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {format(new Date(log.createdAt), 'MMM d, yyyy h:mm a')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DocumentsSection({ documents, users }: { documents: InternalDocument[], users: User[] }) {
  const createDocument = useCreateInternalDocument();
  const { toast } = useToast();
  const deleteDocument = useDeleteInternalDocument();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [newDocument, setNewDocument] = useState({
    title: '',
    description: '',
    category: 'general',
    externalLink: '',
    fileData: '',
    fileName: '',
    fileType: '',
  });

  const getUserName = (userId: string) => {
    const user = users.find(u => u.id === userId);
    return user ? userFullName(user) || 'Unknown' : 'Unknown';
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setDocFile(file);
      setNewDocument(prev => ({
        ...prev,
        fileName: file.name,
        fileType: file.type,
      }));
    }
  };

  const handleSubmit = async () => {
    if (!newDocument.title) return;

    setIsUploading(true);
    let finalFileData = newDocument.fileData;

    try {
      if (docFile) {
        const formData = new FormData();
        formData.append('file', docFile);
        formData.append('bucket', 'documents');

        const uploadResponse = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
          credentials: 'include',
        });

        if (!uploadResponse.ok) {
          const body = await uploadResponse.json().catch(() => null);
          throw new Error(body?.error || 'Upload failed');
        }

        const { publicUrl } = await uploadResponse.json();
        finalFileData = publicUrl;
      }

      createDocument.mutate({
        title: newDocument.title,
        description: newDocument.description || null,
        category: newDocument.category,
        externalLink: newDocument.externalLink || null,
        fileData: finalFileData || null,
        fileName: newDocument.fileName || null,
        fileType: newDocument.fileType || null,
      }, {
        onSuccess: () => {
          setIsDialogOpen(false);
          setDocFile(null);
          setNewDocument({
            title: '',
            description: '',
            category: 'general',
            externalLink: '',
            fileData: '',
            fileName: '',
            fileType: '',
          });
        },
      });
    } catch (error: any) {
      console.error('Upload error:', error);
      toast({ title: "Could not upload the file", description: error.message, variant: "destructive" });
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownload = (doc: InternalDocument) => {
    if (doc.fileData) {
      // Check if it's a URL (starts with http) or base64 (starts with data:)
      if (/^(https?:\/\/|\/api\/files\/)/.test(doc.fileData)) {
        window.open(doc.fileData, '_blank', 'noopener,noreferrer');
      } else {
        const link = document.createElement('a');
        link.href = doc.fileData;
        link.download = doc.fileName || 'document';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } else if (doc.externalLink) {
      // Only http(s) links are opened; blocks javascript:/data: schemes
      try {
        const url = new URL(doc.externalLink);
        if (url.protocol === 'http:' || url.protocol === 'https:') {
          window.open(url.toString(), '_blank', 'noopener,noreferrer');
        }
      } catch {
        /* invalid URL - ignore */
      }
    }
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'legal': return 'bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300';
      case 'financial': return 'bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-300';
      case 'contracts': return 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300';
      case 'general': return 'bg-muted text-foreground/80';
      default: return 'bg-muted text-foreground/80';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Company Documents</h3>
          <p className="text-sm text-muted-foreground">Shared internal documents for founders only.</p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button data-testid="button-add-document">
              <Plus className="h-4 w-4 mr-2" />
              Add Document
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Add Internal Document</DialogTitle>
              <DialogDescription>
                Upload a document or add a link. Do not store sensitive information like passwords or PAN cards.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="doc-name">Document Title *</Label>
                <Input
                  id="doc-name"
                  value={newDocument.title}
                  onChange={(e) => setNewDocument(prev => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g., Partnership Agreement"
                  data-testid="input-document-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="doc-description">Description</Label>
                <Textarea
                  id="doc-description"
                  value={newDocument.description}
                  onChange={(e) => setNewDocument(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Brief description of this document..."
                  data-testid="input-document-description"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="doc-category">Category</Label>
                <Select
                  value={newDocument.category}
                  onValueChange={(v) => setNewDocument(prev => ({ ...prev, category: v }))}
                >
                  <SelectTrigger data-testid="select-document-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="general">General</SelectItem>
                    <SelectItem value="legal">Legal</SelectItem>
                    <SelectItem value="financial">Financial</SelectItem>
                    <SelectItem value="contracts">Contracts</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Document Source</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="doc-file" className="text-xs text-muted-foreground">Upload File</Label>
                    <Input
                      id="doc-file"
                      type="file"
                      onChange={handleFileUpload}
                      className="text-sm"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.png,.jpg,.jpeg"
                      data-testid="input-document-file"
                    />
                  </div>
                  <div>
                    <Label htmlFor="doc-url" className="text-xs text-muted-foreground">Or External Link</Label>
                    <Input
                      id="doc-url"
                      value={newDocument.externalLink}
                      onChange={(e) => setNewDocument(prev => ({ ...prev, externalLink: e.target.value }))}
                      placeholder="https://..."
                      data-testid="input-document-url"
                    />
                  </div>
                </div>
                {newDocument.fileName && (
                  <p className="text-xs text-muted-foreground">File selected: {newDocument.fileName}</p>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
              <Button
                onClick={handleSubmit}
                disabled={!newDocument.title || createDocument.isPending || isUploading}
                data-testid="button-submit-document"
              >
                {(createDocument.isPending || isUploading) ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Upload className="h-4 w-4 mr-2" />
                )}
                Add Document
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {documents.length === 0 ? (
        <Card className="macos-card border-none">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <FolderOpen className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground">No documents uploaded yet.</p>
            <p className="text-sm text-muted-foreground">Click "Add Document" to upload your first document.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 [&>*]:min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {documents.map(doc => (
            <Card key={doc.id} className="macos-card border-none" data-testid={`document-card-${doc.id}`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-primary/10">
                      <FileText className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <h4 className="font-medium text-sm">{doc.title}</h4>
                      <Badge className={`text-[10px] ${getCategoryColor(doc.category)}`}>
                        {doc.category}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0">
                  <EditDocumentButton document={doc} />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                    onClick={() => { if (window.confirm("Delete this document? This cannot be undone.")) deleteDocument.mutate(doc.id); }}
                    aria-label="Delete document"
                    data-testid={`button-delete-document-${doc.id}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  </div>
                </div>
                {doc.description && (
                  <p className="text-xs text-muted-foreground mb-3 line-clamp-2">{doc.description}</p>
                )}
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Uploaded by {getUserName(doc.uploadedById)}</span>
                  <span>{format(new Date(doc.createdAt), 'MMM d, yyyy')}</span>
                </div>
                {(doc.fileData || doc.externalLink) && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full mt-3"
                    onClick={() => handleDownload(doc)}
                    data-testid={`button-download-document-${doc.id}`}
                  >
                    {doc.externalLink ? (
                      <>
                        <ExternalLink className="h-3 w-3 mr-2" />
                        Open Link
                      </>
                    ) : (
                      <>
                        <Download className="h-3 w-3 mr-2" />
                        Download
                      </>
                    )}
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}


function EditInvestmentButton({ investment }: { investment: FounderInvestment }) {
  const update = useUpdateFounderInvestment();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ amount: '', description: '', investedOn: '' });

  const openDialog = () => {
    setForm({
      amount: String(investment.amount ?? ''),
      description: investment.description || '',
      investedOn: new Date(investment.investedOn).toISOString().split('T')[0],
    });
    setOpen(true);
  };

  return (
    <>
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={openDialog} aria-label="Edit investment" data-testid={`edit-investment-${investment.id}`}>
        <Pencil className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="macos-panel">
          <DialogHeader>
            <DialogTitle>Edit Investment</DialogTitle>
            <DialogDescription>Update the amount, description or date.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Amount (₹)</Label>
              <Input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Date</Label>
              <Input type="date" value={form.investedOn} onChange={e => setForm({ ...form, investedOn: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              disabled={!form.amount || update.isPending}
              onClick={() => update.mutate({ id: investment.id, data: form }, { onSuccess: () => setOpen(false) })}
            >
              {update.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EditDocumentButton({ document: doc }: { document: InternalDocument }) {
  const update = useUpdateInternalDocument();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', category: 'general', externalLink: '' });

  const openDialog = () => {
    setForm({
      title: doc.title,
      description: doc.description || '',
      category: doc.category,
      externalLink: doc.externalLink || '',
    });
    setOpen(true);
  };

  return (
    <>
      <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={openDialog} aria-label="Edit document" data-testid={`button-edit-document-${doc.id}`}>
        <Pencil className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Document</DialogTitle>
            <DialogDescription>Change the title, description, category or link. To replace the file, delete and re-add it.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Title *</Label>
              <Input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Select value={form.category} onValueChange={v => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">General</SelectItem>
                  <SelectItem value="legal">Legal</SelectItem>
                  <SelectItem value="financial">Financial</SelectItem>
                  <SelectItem value="contracts">Contracts</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>External Link</Label>
              <Input value={form.externalLink} onChange={e => setForm({ ...form, externalLink: e.target.value })} placeholder="https://..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              disabled={!form.title || update.isPending}
              onClick={() => update.mutate({ id: doc.id, data: { ...form, externalLink: form.externalLink || null, description: form.description || null } }, { onSuccess: () => setOpen(false) })}
            >
              {update.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
