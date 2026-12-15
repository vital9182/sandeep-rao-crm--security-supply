import { useMemo, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { ArrowLeft, ArrowRightLeft, IndianRupee, Loader2, Mail, Pencil, Phone, Plus, User } from "lucide-react";
import { useLeads, useStories, useUpdateStory } from "@/lib/queries";
import { KanbanBoard, type KanbanStatus } from "@/components/KanbanBoard";
import { StoryModal } from "@/components/StoryModal";
import { CreateStoryModal } from "@/components/CreateStoryModal";
import { ConvertLeadDialog } from "@/components/ConvertLeadDialog";
import { LeadNotes } from "@/components/LeadNotes";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import type { Story } from "@shared/schema";

/** One lead: the tasks to be done before the sale, on the same board a client has, plus its notes. */
export default function LeadDetail() {
  const [, params] = useRoute("/leads/:id");
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { data: leads = [], isLoading: isLoadingLeads } = useLeads();
  const { data: allStories = [], isLoading: isLoadingStories } = useStories();
  const { mutate: updateStory } = useUpdateStory();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isConvertOpen, setIsConvertOpen] = useState(false);

  const lead = (leads as any[]).find((l) => l.id === params?.id);
  const stories = useMemo(() => (allStories as Story[]).filter((s) => s.leadId === params?.id), [allStories, params?.id]);
  const open = stories.filter((s) => s.status !== "Done");
  const overdue = open.filter((s) => new Date(s.dueDate).getTime() < Date.now()).length;
  const selected = stories.find((s) => s.id === selectedId) || null;

  if (isLoadingLeads || isLoadingStories) {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="p-10 text-center space-y-3">
        <p>This lead is no longer here. It may have been converted to a client or deleted.</p>
        <Link href="/leads" className="text-primary underline">Back to leads</Link>
      </div>
    );
  }

  const moveStory = (storyId: string, status: KanbanStatus) => {
    updateStory({ id: storyId, data: { status } });
    toast({ title: "Status Updated", description: `Story moved to ${status}` });
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] sm:h-[calc(100vh-8rem)] flex flex-col space-y-4 animate-in fade-in duration-500">
      <div className="flex flex-col gap-4 border-b border-white/10 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/leads">
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0 rounded-full" aria-label="Back to leads">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">{lead.name}</h1>
            <Badge variant="secondary">Lead</Badge>
            <Badge>{lead.stage}</Badge>
            {lead.industry && <Badge variant="outline">{lead.industry}</Badge>}
          </div>
          <div className="w-full sm:w-auto sm:ml-auto flex flex-wrap gap-2">
            <Button variant="outline" className="w-full sm:w-auto gap-2" onClick={() => setLocation(`/leads?edit=${lead.id}`)} data-testid="button-edit-lead">
              <Pencil className="h-4 w-4" />
              Edit Lead
            </Button>
            <Button variant="outline" className="w-full sm:w-auto gap-2 border-primary/20 text-primary hover:bg-primary/5" onClick={() => setIsConvertOpen(true)} data-testid="button-convert-lead">
              <ArrowRightLeft className="h-4 w-4" />
              Convert to Client
            </Button>
            <Button className="w-full sm:w-auto gap-2 shadow-lg shadow-primary/20" onClick={() => setIsCreateOpen(true)} data-testid="button-add-story">
              <Plus className="h-4 w-4" />
              Add Story
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <span data-testid="lead-task-summary">
            <span className="font-medium text-foreground">{open.length}</span> open ·{" "}
            <span className={overdue ? "font-medium text-red-600 dark:text-red-300" : "font-medium text-foreground"}>{overdue}</span> overdue ·{" "}
            <span className="font-medium text-foreground">{stories.length - open.length}</span> done
          </span>
          {Number(lead.estimatedValue) > 0 && (
            <span className="flex items-center gap-1"><IndianRupee className="h-4 w-4 text-green-500" /><span className="font-medium text-foreground">{Number(lead.estimatedValue).toLocaleString("en-IN")}</span> Est. value</span>
          )}
          {lead.contactName && <span className="flex items-center gap-1"><User className="h-4 w-4" />{lead.contactName}</span>}
          {lead.contactEmail && <span className="flex items-center gap-1 min-w-0 break-all"><Mail className="h-4 w-4 shrink-0" />{lead.contactEmail}</span>}
          {lead.contactPhone && <span className="flex items-center gap-1"><Phone className="h-4 w-4" />{lead.contactPhone}</span>}
        </div>
      </div>

      <Tabs defaultValue="tasks" className="flex-1 min-h-0 flex flex-col">
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="tasks" data-testid="tab-lead-tasks">Tasks ({stories.length})</TabsTrigger>
          <TabsTrigger value="notes" data-testid="tab-lead-notes">Notes</TabsTrigger>
        </TabsList>

        <TabsContent value="tasks" className="flex-1 min-h-0 mt-4">
          <KanbanBoard stories={stories} onStoryMove={moveStory} onStoryClick={(s) => setSelectedId(s.id)} />
        </TabsContent>

        <TabsContent value="notes" className="flex-1 min-h-0 mt-4 overflow-auto">
          <div className="max-w-3xl macos-card p-4 sm:p-6">
            {lead.notes && <p className="text-sm whitespace-pre-line mb-4 pb-4 border-b border-border">{lead.notes}</p>}
            <LeadNotes leadId={lead.id} />
          </div>
        </TabsContent>
      </Tabs>

      <StoryModal
        story={selected}
        client={{ ...lead, kind: "lead" }}
        open={!!selected}
        onOpenChange={(o) => !o && setSelectedId(null)}
      />

      <CreateStoryModal open={isCreateOpen} onOpenChange={setIsCreateOpen} defaultLeadId={lead.id} />

      <ConvertLeadDialog lead={isConvertOpen ? lead : null} onClose={() => setIsConvertOpen(false)} onConverted={(c) => setLocation(`/clients/${c.id}`)} />
    </div>
  );
}
