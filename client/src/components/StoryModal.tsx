import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AssigneePicker } from "@/components/AssigneePicker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Clock, Paperclip, Send, Wand2, Mail, X, Loader2, Image, FileText, Trash2, History, Pencil, Check, ChevronDown } from "lucide-react";
import { format } from "date-fns";
import { useState, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useComments, useCreateComment, useEditComment, useDeleteComment, useUpdateStory, useDeleteStory, useSentEmails, useCreateSentEmail, useUsers, useStory } from "@/lib/queries";
import { AcceptDecline } from "@/components/AcceptDecline";
import { isWaiting } from "@/lib/boards";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/lib/auth";
import { canDeleteStory, perms, ownsStory, givenBy } from "@shared/roles";
import { MentionTextarea, MentionText } from "@/components/MentionTextarea";
import { RepeatControls } from "@/components/RepeatControls";
import { StoryAttendance } from "@/components/AttendanceCalendar";
import { SalesReportForm } from "@/components/SalesReportForm";
import { useStorySalesReport } from "@/lib/salesQueries";
import { useRecurringTasks, useDeleteRecurringTask } from "@/lib/serviceQueries";
import { assignedByLabel } from "@/lib/assignee";
import { AttachmentStrip, FileActions, ImageViewer, isImage, type Attachment } from "@/components/Attachments";
import { istDate } from "@shared/istDate";
import { useToast } from "@/hooks/use-toast";

type StoryData = {
  id: string;
  clientId: string | null;
  leadId?: string | null;
  title: string;
  description?: string | null;
  assignedTo?: string | null;
  priority: string;
  estimatedEffortHours?: number | null;
  dueDate?: Date | string | null;
  status: string;
  progressPercent?: number | null;
  person?: string | null;
  tags?: string[] | null;
};

type ClientData = {
  id: string;
  kind?: "client" | "lead";
  name: string;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
};

interface StoryModalProps {
  story: StoryData | null;
  client?: ClientData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function StoryModal({ story: initialStory, client, open, onOpenChange }: StoryModalProps) {
  const { data: freshStory, error: storyError } = useStory(initialStory?.id || '');
  const story = freshStory || initialStory;
  const { user } = useAuth();
  const { toast } = useToast();
  // Someone else deleted this story (or took it off your board) while it was open: close it with a clear note
  useEffect(() => {
    if (open && storyError && /not found|404/i.test(String((storyError as any)?.message || storyError))) {
      toast({ title: "This story is no longer available", description: "It was deleted or reassigned by someone else." });
      onOpenChange(false);
    }
  }, [open, storyError]);
  const [activeTab, setActiveTab] = useState("details");
  const [showMeta, setShowMeta] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [commentAttachment, setCommentAttachment] = useState<File | null>(null);
  const [draftSubject, setDraftSubject] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [emailNotes, setEmailNotes] = useState("");
  const [isGeneratingEmail, setIsGeneratingEmail] = useState(false);
  const [showTimeLog, setShowTimeLog] = useState(false);
  const [timeLogHours, setTimeLogHours] = useState("");
  const [timeLogNote, setTimeLogNote] = useState("");
  const [localProgress, setLocalProgress] = useState<number>(story?.progressPercent || 0);
  const [isEditing, setIsEditing] = useState(false);
  // On wide screens the comments column opens at the newest comment, right above the comment box
  const commentsListRef = useRef<HTMLDivElement>(null);
  // Long descriptions fold to 6 lines so the comments start close to the top
  const [descExpanded, setDescExpanded] = useState(false);
  const longDescription = (story?.description || '').length > 320 || (story?.description || '').split('\n').length > 6;
  useEffect(() => { setDescExpanded(false); }, [story?.id]);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editPriority, setEditPriority] = useState('');
  const [editPerson, setEditPerson] = useState('');
  const [editAssignedTo, setEditAssignedTo] = useState('unassigned');
  const [editDueDate, setEditDueDate] = useState('');
  const [editHours, setEditHours] = useState('');
  const [editTags, setEditTags] = useState('');

  // Progress is saved ONCE, shortly after the bar stops moving (dragging used to send a save per 5% step;
  // they finished out of order and refreshes pulled the bar back). While a save is pending or running,
  // refreshed data never overwrites the bar.
  const progressSave = useRef<{ timer: ReturnType<typeof setTimeout> | null; pending: number | null; seq: number }>({ timer: null, pending: null, seq: 0 });
  const saveProgress = (value: number, delayMs: number) => {
    const ps = progressSave.current;
    ps.pending = value;
    if (ps.timer) clearTimeout(ps.timer);
    ps.timer = setTimeout(() => {
      ps.timer = null;
      const seq = ++ps.seq;
      updateStory(
        { id: story.id, data: { progressPercent: value } },
        {
          onSettled: () => { if (seq === ps.seq) ps.pending = null; },
          onSuccess: () => toast({ title: "Progress updated", description: `Progress set to ${value}%` }),
          onError: (e: Error) => { if (seq === ps.seq) { ps.pending = null; setLocalProgress(story?.progressPercent || 0); } toast({ title: "Could not save progress", description: e.message, variant: "destructive" }); },
        },
      );
    }, delayMs);
  };
  useEffect(() => () => { if (progressSave.current.timer) clearTimeout(progressSave.current.timer); }, []);

  // Sync local progress when the story changes (another story opened, or someone else changed it)
  useEffect(() => {
    if (progressSave.current.pending !== null) return; // our own save is still on its way
    setLocalProgress(story?.progressPercent || 0);
  }, [story?.id, story?.progressPercent]);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const { data: comments = [], isLoading: isLoadingComments } = useComments(story?.id || '');
  // Every file posted in this story's comments, for the Attachments strip and the image viewer
  const attachments: Attachment[] = (comments as any[])
    .filter((c) => c.attachmentData && c.attachmentName)
    .map((c) => ({ id: c.id, name: c.attachmentName, type: c.attachmentType, url: c.attachmentData, by: c.authorName }));
  const storyImages = attachments.filter(isImage);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const openImage = (a: Attachment) => { const i = storyImages.findIndex((x) => x.id === a.id); if (i >= 0) setViewerIndex(i); };
  useEffect(() => { setViewerIndex(null); }, [story?.id]);
  useEffect(() => {
    const el = commentsListRef.current;
    if (el && el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
  }, [story?.id, comments.length, open]);
  // Emailing clients is for founders only for now; everyone else sees "Coming soon"
  const canEmail = perms.isFounder(user);
  const { data: sentEmails = [], isLoading: isLoadingSentEmails, refetch: refetchEmails } = useSentEmails(canEmail ? story?.id || '' : '');
  const { data: users = [] } = useUsers();
  // Somebody only @mentioned here (not assignee, assigner, their team lead or a manager) can read and reply
  const canWorkOn = !story || perms.viewAllStories(user) || ownsStory(story as any, user as any) || givenBy(story as any, user as any)
    || (perms.isTeamLead(user) && !!(user as any)?.team && (users as any[]).some((u) => u.team === (user as any).team && ownsStory(story as any, u)));
  // Stories of the Sales team get a "Daily numbers" tab (calls, CD, orders, order value) that feeds the Sales dashboard
  const salesOwner = story ? (users as any[]).find((u) => u.id === (story as any).assignedTo) : undefined;
  const isSalesStory = salesOwner?.team === 'Sales';
  const { data: salesReport, isFetched: salesFetched } = useStorySalesReport(story?.id || '', isSalesStory);
  // Opening a daily report that has no numbers yet starts on the tab where they are entered
  useEffect(() => {
    setActiveTab(isSalesStory && salesFetched && !salesReport && !!(story as any)?.recurringTaskId ? 'numbers' : 'details');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id, isSalesStory, salesFetched]);
  // A repeating copy can be removed for that day only, or the whole repeating task stopped for good (by whoever set it up, or a founder)
  const { data: myRules = [] } = useRecurringTasks(!!(story as any)?.recurringTaskId);
  const { mutate: stopForGood } = useDeleteRecurringTask();
  const ruleOfStory = myRules.find((r) => r.id === (story as any)?.recurringTaskId);
  const canStopForGood = !!ruleOfStory && (perms.manageAllRepeating(user) || (ruleOfStory as any).createdBy === (user as any)?.id);
  const { mutate: createComment, isPending: isPostingComment } = useCreateComment();
  const { mutate: updateStory } = useUpdateStory();
  const { mutate: deleteStory } = useDeleteStory();
  const editComment = useEditComment(story?.id || '');
  const removeComment = useDeleteComment(story?.id || '');
  const [editingComment, setEditingComment] = useState<{ id: string; text: string } | null>(null);
  const [confirmCommentDelete, setConfirmCommentDelete] = useState<string | null>(null);
  const giverName = (() => { const g = (users as any[]).find((u) => u.id === (story as any)?.assignedBy); return g ? `${g.firstName || ''} ${g.lastName || ''}`.trim() : 'Someone'; })();
  const { mutate: createSentEmail, isPending: isSendingEmail } = useCreateSentEmail();
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);

  if (!story) return null;

  const handlePostComment = async () => {
    if (!newComment.trim() && !commentAttachment) return;

    const userName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : 'Anonymous';

    let attachmentData: string | null = null;
    let attachmentName: string | null = null;
    let attachmentType: string | null = null;

    // Upload attachment to local file storage if provided
    if (commentAttachment) {
      setIsUploadingAttachment(true);
      try {
        const formData = new FormData();
        formData.append('file', commentAttachment);
        formData.append('bucket', 'attachments');

        const uploadResponse = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
          credentials: 'include',
        });

        if (!uploadResponse.ok) {
          const body = await uploadResponse.json().catch(() => ({}));
          throw new Error(body.error || 'Failed to upload attachment');
        }

        const { publicUrl, fileName } = await uploadResponse.json();
        attachmentData = publicUrl;
        attachmentName = fileName;
        attachmentType = commentAttachment.type;
      } catch (error: any) {
        console.error('Upload error:', error);
        toast({
          title: "Upload Failed",
          description: error.message || "Failed to upload attachment",
          variant: "destructive"
        });
        setIsUploadingAttachment(false);
        return;
      }
      setIsUploadingAttachment(false);
    }

    createComment({
      storyId: story.id,
      data: {
        storyId: story.id,
        authorId: user?.id || 'system',
        authorName: userName,
        body: newComment.trim() || (attachmentName ? `Attached: ${attachmentName}` : ''),
        attachmentName,
        attachmentType,
        attachmentData,
      }
    }, {
      onSuccess: () => {
        setNewComment("");
        setCommentAttachment(null);
      }
    });
  };

  const handleGenerateDraft = async () => {
    setIsGeneratingEmail(true);

    try {
      const userName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'The Team' : 'The Team';

      const response = await fetch(`/api/stories/${story.id}/generate-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userNotes: emailNotes,
          progressPercent: localProgress,
          senderName: userName
        })
      });

      if (!response.ok) {
        throw new Error('Failed to generate email');
      }

      const result = await response.json();
      setDraftSubject(result.subject);
      setDraftBody(result.body);

      toast({
        title: "Email generated",
        description: "AI has drafted your email. Feel free to edit it before sending."
      });
    } catch (error) {
      console.error('Error generating email:', error);
      toast({
        title: "Generation failed",
        description: "Could not generate email. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsGeneratingEmail(false);
    }
  };

  const handleDiscardDraft = () => {
    setDraftSubject("");
    setDraftBody("");
    toast({ title: "Draft discarded" });
  };

  const handleSendEmail = async () => {
    if (!draftSubject.trim() || !draftBody.trim()) {
      toast({ title: "Please fill in subject and body", variant: "destructive" });
      return;
    }

    if (!client?.contactEmail) {
      toast({ title: "This client has no contact email", description: "Add one in the client's details first.", variant: "destructive" });
      return;
    }

    createSentEmail({
      storyId: story.id,
      data: {
        subject: draftSubject,
        body: draftBody,
        status: 'sent',
        recipientEmail: client?.contactEmail || null,
        recipientName: client?.contactName || null,
      }
    }, {
      onSuccess: () => {
        toast({
          title: "Email sent",
          description: `Sent to ${client?.contactEmail || client?.contactName || 'client'}.`
        });
        setDraftSubject("");
        setDraftBody("");
        refetchEmails();
      },
      onError: () => {
        toast({
          title: "Failed to send email",
          variant: "destructive"
        });
      }
    });
  };

  const handleLogTime = () => {
    const hours = parseFloat(timeLogHours);
    if (isNaN(hours) || hours <= 0) {
      toast({ title: "Please enter valid hours", variant: "destructive" });
      return;
    }
    const currentActual = parseFloat((story as any).actualHoursSpent || '0') || 0;
    updateStory({
      id: story.id,
      data: { actualHoursSpent: String(currentActual + hours) }
    });
    toast({ title: "Time logged", description: `${hours}h added to "${story.title}"` });
    setTimeLogHours("");
    setTimeLogNote("");
    setShowTimeLog(false);
  };

  const userName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : 'User';

  const startEditing = () => {
    setEditTitle(story.title);
    setEditDescription(story.description || '');
    setEditStatus(story.status);
    setEditPriority(story.priority);
    setEditPerson(story.person || '');
    setEditAssignedTo(story.assignedTo || 'unassigned');
    setEditDueDate(story.dueDate ? istDate(new Date(story.dueDate)) : ''); // the date in India, not in UTC
    setEditHours(String(story.estimatedEffortHours || 0));
    setEditTags((story.tags || []).join(', '));
    setIsEditing(true);
  };

  const saveEdits = () => {
      const finalAssignedTo = editAssignedTo === 'unassigned' ? null : editAssignedTo;
      
      // Fallback person name
      let personName = "Unassigned";
      if (finalAssignedTo) {
        const selectedUser = users.find((u: any) => u.id === finalAssignedTo);
        if (selectedUser) {
          personName = `${selectedUser.firstName || ''} ${selectedUser.lastName || ''}`.trim();
        }
      } else {
        personName = "Unassigned";
      }

      // Send only what was changed: re-sending the status as it was when Edit opened undid progress-bar moves,
      // and re-sending the date moved the due time to 5:30 AM (a date box is read as UTC midnight).
      const originalDue = story.dueDate ? istDate(new Date(story.dueDate)) : '';
      updateStory({
        id: story.id,
        data: {
          title: editTitle.trim() || story.title,
          description: editDescription.trim(),
          ...(editStatus !== story.status ? { status: editStatus } : {}),
          priority: editPriority,
          person: personName,
          assignedTo: finalAssignedTo,
          // midnight India time = "that day"; the server makes it 11:59 PM
          ...(editDueDate && editDueDate !== originalDue ? { dueDate: new Date(`${editDueDate}T00:00:00+05:30`) } : {}),
        estimatedEffortHours: parseInt(editHours) || 0,
        tags: editTags ? editTags.split(',').map(t => t.trim()).filter(Boolean) : [],
      }
    }, {
      onSuccess: () => {
        setIsEditing(false);
        toast({ title: 'Story updated successfully' });
      }
    });
  };

  return (
    <>
      <ImageViewer images={storyImages} index={viewerIndex} onIndex={setViewerIndex} onClose={() => setViewerIndex(null)} />
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl lg:max-w-6xl h-[calc(100vh-1rem)] sm:h-[85vh] p-0 gap-0 overflow-hidden glass-panel border-white/20 dark:border-white/10 [&>button]:hidden">
          <div className="flex flex-col md:flex-row h-full overflow-hidden">
            {/* Meta & Status: a collapsible strip on top for phones, a left sidebar from md up */}
            <div className="w-full md:w-72 shrink-0 bg-muted/30 border-b md:border-b-0 md:border-r border-white/10 dark:border-white/10">
              <button
                type="button"
                className="md:hidden w-full flex items-center justify-between gap-2 px-4 py-3 min-h-11 text-sm font-medium"
                onClick={() => setShowMeta((v) => !v)}
                aria-expanded={showMeta}
                data-testid="button-toggle-meta"
              >
                <span className="truncate">{story.status} · {story.person || "Unassigned"}</span>
                <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", showMeta && "rotate-180")} />
              </button>
              <div className={cn("md:h-full md:max-h-none md:block overflow-y-auto overflow-x-hidden", showMeta ? "block max-h-[45dvh]" : "hidden")}>
              <div className="p-4 sm:p-6 flex flex-col gap-4 sm:gap-6 min-w-0">
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Status</h4>
                  <Badge variant="outline" className={cn(
                    "w-full justify-center py-1.5 text-sm",
                    story.status === 'Done' ? "bg-green-500/10 text-green-600 dark:text-green-300 border-green-500/20" : "bg-white/50 dark:bg-white/[0.08]"
                  )}>
                    {story.status}
                  </Badge>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Assignee</h4>
                  <div className="flex items-center gap-3 p-2 rounded-lg bg-white/40 dark:bg-white/[0.05] border border-white/20 dark:border-white/10">
                    <Avatar className="h-8 w-8">
                      <AvatarFallback>{(story.person || 'U').charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div className="overflow-hidden">
                      <p className="text-sm font-medium truncate">
                        {story.assignedTo ? (
                          (() => {
                            const assigneeUser = users.find((u: any) => u.id === story.assignedTo);
                            return assigneeUser 
                              ? `${assigneeUser.firstName || ''} ${assigneeUser.lastName || ''}`.trim()
                              : story.person || "Unassigned";
                          })()
                        ) : (
                          story.person || 'Unassigned'
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground truncate" data-testid="details-assigned-by">{assignedByLabel(story as any, users, true)}</p>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Details</h4>
                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Priority</span>
                      <span className="font-medium">{story.priority}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Estimate</span>
                      <span className="font-medium">{story.estimatedEffortHours || 0}h</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Logged</span>
                      <span className="font-medium">{parseFloat((story as any).actualHoursSpent || '0') || 0}h</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Due Date</span>
                      <span className="font-medium">{story.dueDate ? format(new Date(story.dueDate), 'MMM d') : 'Not set'}</span>
                    </div>
                  </div>
                </div>

                {!canWorkOn && (
                  <div className="rounded-xl border bg-muted/40 p-3 text-sm" data-testid="mention-reader">
                    You were @mentioned on this story: you can read it and reply in the comments. Only the people working on it can change it.
                  </div>
                )}

                {isWaiting(story as any, user as any) && (
                  <div className="rounded-xl border border-primary/30 bg-primary/[0.05] p-3 space-y-2" data-testid="modal-accept">
                    <p className="text-sm">{giverName} gave you this story. Accept it and pick when you'll do it, or decline with a reason.</p>
                    <AcceptDecline story={story as any} giverName={giverName} onDone={() => onOpenChange(false)} />
                  </div>
                )}

                {story.recurringTaskId && (story as any).occurrenceDate && <StoryAttendance userId={story.assignedTo} date={(story as any).occurrenceDate} />}
                {story.recurringTaskId && <RepeatControls ruleId={story.recurringTaskId} storyId={story.id} setBy={giverName} onDeleteCopy={() => { deleteStory(story.id); onOpenChange(false); }} onChanged={() => onOpenChange(false)} copyLabel={(story as any).occurrenceDate ? format(new Date((story as any).occurrenceDate + 'T12:00:00'), 'd MMM') : ''} />}

                <div className="mt-auto">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Tags</h4>
                  <div className="flex flex-wrap gap-2">
                    {(story.tags || []).map((tag: string) => (
                      <Badge key={tag} variant="secondary" className="text-xs bg-white/50 dark:bg-white/[0.08] hover:bg-white/70 dark:hover:bg-white/10 transition-colors">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
              </div>
            </div>

            {/* Main Content Area */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <div className="p-4 sm:p-6 border-b border-white/10 dark:border-white/10">
                <DialogHeader className="text-left">
                  <div className="flex items-start justify-between gap-4">
                    <DialogTitle className="text-2xl font-bold leading-tight pr-2">
                      {isEditing ? (
                        <Input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="text-2xl font-bold bg-white/60 dark:bg-white/[0.08] border-primary/40 h-auto py-1"
                          data-testid="input-edit-title"
                        />
                      ) : story.title}
                    </DialogTitle>
                    <div className="flex gap-1.5 flex-shrink-0">
                      {isEditing ? (
                        <>
                          <Button
                            variant="outline"
                            size="icon"
                            className="rounded-full h-8 w-8 text-green-600 dark:text-green-300 border-green-300 dark:border-green-500/40 hover:bg-green-50"
                            onClick={saveEdits}
                            data-testid="button-save-story"
                            title="Save changes"
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="rounded-full h-8 w-8"
                            onClick={() => setIsEditing(false)}
                            title="Cancel editing"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <>
                          {canWorkOn && (<>
                          <Button
                            variant="outline"
                            size="icon"
                            className="rounded-full h-8 w-8 text-primary hover:bg-primary/10 hover:border-primary"
                            onClick={startEditing}
                            data-testid="button-edit-story"
                            aria-label="Edit story"
                            title="Edit story"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className={cn("rounded-full h-8 w-8", showTimeLog && "bg-primary/10 border-primary")}
                            onClick={() => setShowTimeLog(!showTimeLog)}
                            data-testid="button-time-log"
                            aria-label="Log time"
                            title="Log time"
                          >
                            <Clock className="h-4 w-4" />
                          </Button>
                          </>)}
                          {canDeleteStory(user, story) && (
                          <Button
                            variant="outline"
                            size="icon"
                            className="rounded-full h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10 hover:border-destructive"
                            onClick={() => setShowDeleteConfirm(true)}
                            data-testid="button-delete-story"
                            aria-label="Delete story"
                            title="Delete story"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="rounded-full h-8 w-8 ml-1"
                            onClick={() => onOpenChange(false)}
                            data-testid="button-close-story"
                            aria-label="Close"
                            title="Close"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                  <DialogDescription className="mt-2 text-base">
                    {story.leadId ? 'Lead' : 'Client'}: <span className="font-medium text-primary">{client?.name || (story.leadId ? 'Unknown Lead' : 'Unknown Client')}</span>
                    {client?.contactName && (
                      <span className="text-muted-foreground"> ({client.contactName})</span>
                    )}
                  </DialogDescription>
                </DialogHeader>

                {/* Time Log Panel */}
                {showTimeLog && (
                  <div className="mt-4 p-4 rounded-lg bg-white/40 dark:bg-white/[0.05] border border-white/20 dark:border-white/10 animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-sm font-medium flex items-center gap-2">
                        <Clock className="h-4 w-4" />
                        Log Time
                      </h4>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setShowTimeLog(false)}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs">Hours</Label>
                        <Input
                          type="number"
                          step="0.5"
                          min="0"
                          placeholder="e.g., 2.5"
                          value={timeLogHours}
                          onChange={(e) => setTimeLogHours(e.target.value)}
                          className="bg-white/60 dark:bg-white/[0.08]"
                          data-testid="input-time-hours"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Note (optional)</Label>
                        <Input
                          placeholder="What did you work on?"
                          value={timeLogNote}
                          onChange={(e) => setTimeLogNote(e.target.value)}
                          className="bg-white/60 dark:bg-white/[0.08]"
                          data-testid="input-time-note"
                        />
                      </div>
                    </div>
                    <Button size="sm" className="mt-3 w-full" onClick={handleLogTime} data-testid="button-log-time">
                      Log Time
                    </Button>
                  </div>
                )}
              </div>

              <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0 min-w-0">
                <div className="px-6 pt-4 border-b border-white/10 dark:border-white/10 bg-white/20 dark:bg-white/[0.05]">
                  <TabsList className="bg-transparent p-0 gap-4 sm:gap-6 h-auto w-full">
                    <TabsTrigger
                      value="details"
                      className="bg-transparent p-0 pb-3 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none transition-all"
                      data-testid="tab-overview"
                    >
                      Overview
                    </TabsTrigger>
                    {isSalesStory && (
                      <TabsTrigger
                        value="numbers"
                        className="bg-transparent p-0 pb-3 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none transition-all gap-1.5"
                        data-testid="tab-numbers"
                      >
                        Daily numbers
                        {!salesReport && <span className="h-2 w-2 rounded-full bg-primary" title="Not filed yet" />}
                      </TabsTrigger>
                    )}
                    {canEmail ? (
                      <>
                        <TabsTrigger
                          value="email"
                          className="bg-transparent p-0 pb-3 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none transition-all"
                          data-testid="tab-email"
                        >
                          Email Draft
                        </TabsTrigger>
                        <TabsTrigger
                          value="emails"
                          className="bg-transparent p-0 pb-3 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none transition-all"
                          data-testid="tab-emails"
                        >
                          Emails ({sentEmails.length})
                        </TabsTrigger>
                      </>
                    ) : (
                      <TabsTrigger
                        value="email-soon"
                        className="bg-transparent p-0 pb-3 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none transition-all gap-1.5"
                        data-testid="tab-email-soon"
                      >
                        Email
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Coming soon</span>
                      </TabsTrigger>
                    )}
                  </TabsList>
                </div>

                <ScrollArea className="flex-1 min-w-0 [&>[data-radix-scroll-area-viewport]]:!overflow-x-hidden [&>[data-radix-scroll-area-viewport]>div]:!block">
                  <div className="p-4 sm:p-6">
                    <TabsContent value="details" className="mt-0 space-y-6 outline-none lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8 lg:items-start">
                      <div className="space-y-6 min-w-0">
                      {isEditing ? (
                        <div className="space-y-4 p-4 rounded-xl border border-primary/20 bg-primary/5">
                          <p className="text-xs font-semibold text-primary uppercase tracking-wider">Editing Story</p>
                          <div className="space-y-2">
                            <Label className="text-xs">Description</Label>
                            <Textarea
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              className="bg-white/60 dark:bg-white/[0.08] min-h-[120px] resize-none"
                              placeholder="Story description..."
                              data-testid="input-edit-description"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-2">
                              <Label className="text-xs">Status</Label>
                              <select
                                value={editStatus}
                                onChange={(e) => setEditStatus(e.target.value)}
                                className="w-full h-9 rounded-md border border-input bg-white/60 dark:bg-white/[0.08] px-3 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                                data-testid="select-edit-status"
                              >
                                <option value="To Do">To Do</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Blocked">Blocked</option>
                                <option value="Review">Review</option>
                                <option value="Done">Done</option>
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs">Priority</Label>
                              <select
                                value={editPriority}
                                onChange={(e) => setEditPriority(e.target.value)}
                                className="w-full h-9 rounded-md border border-input bg-white/60 dark:bg-white/[0.08] px-3 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                                data-testid="select-edit-priority"
                              >
                                <option value="Low">Low</option>
                                <option value="Medium">Medium</option>
                                <option value="High">High</option>
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs">Assignee</Label>
                              <AssigneePicker
                                users={users}
                                value={editAssignedTo}
                                onChange={setEditAssignedTo}
                                className="h-9 bg-white/60 dark:bg-white/[0.08] focus:outline-none focus:ring-1 focus:ring-ring"
                                testId="select-edit-assignee"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs">Due Date</Label>
                              <Input
                                type="date"
                                value={editDueDate}
                                onChange={(e) => setEditDueDate(e.target.value)}
                                className="bg-white/60 dark:bg-white/[0.08]"
                                data-testid="input-edit-due-date"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs">Estimated Hours</Label>
                              <Input
                                type="number"
                                min="0"
                                value={editHours}
                                onChange={(e) => setEditHours(e.target.value)}
                                className="bg-white/60 dark:bg-white/[0.08]"
                                data-testid="input-edit-hours"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label className="text-xs">Tags (comma-separated)</Label>
                              <Input
                                value={editTags}
                                onChange={(e) => setEditTags(e.target.value)}
                                className="bg-white/60 dark:bg-white/[0.08]"
                                placeholder="e.g. payment, followup"
                                data-testid="input-edit-tags"
                              />
                            </div>
                          </div>
                          <div className="flex gap-2 justify-end pt-2">
                            <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)}>Cancel</Button>
                            <Button size="sm" onClick={saveEdits} className="gap-1">
                              <Check className="h-3 w-3" /> Save Changes
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Label className="text-muted-foreground text-xs uppercase tracking-wider">Description</Label>
                          <div className="min-h-[64px] p-4 rounded-lg bg-white/40 dark:bg-white/[0.05] border border-white/20 dark:border-white/10 text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]" data-testid="story-description">
                            <div className={cn(longDescription && !descExpanded && "line-clamp-6")}>{story.description || 'No description provided.'}</div>
                          </div>
                          {longDescription && (
                            <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setDescExpanded((v) => !v)} data-testid="description-toggle">
                              {descExpanded ? 'Show less' : 'Show more'}
                            </button>
                          )}
                        </div>
                      )}

                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <Label className="text-muted-foreground text-xs uppercase tracking-wider">Progress</Label>
                          <span className="text-sm font-medium">{localProgress}%</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="5"
                            value={localProgress}
                            onChange={(e) => {
                              const newProgress = parseInt(e.target.value);
                              setLocalProgress(newProgress); // the bar follows the finger; saved once it stops
                              saveProgress(newProgress, 600);
                            }}
                            className="flex-1 min-w-[140px] h-2 accent-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={!canWorkOn}
                            data-testid="input-progress-slider"
                          />
                          <div className="flex gap-1">
                            {[0, 25, 50, 75, 100].map((val) => (
                              <Button
                                key={val}
                                variant="ghost"
                                size="sm"
                                className={cn(
                                  "h-7 px-2 text-xs",
                                  localProgress === val && "bg-primary/10 text-primary"
                                )}
                                disabled={!canWorkOn}
                                onClick={() => {
                                  setLocalProgress(val);
                                  saveProgress(val, 0);
                                }}
                                data-testid={`button-progress-${val}`}
                              >
                                {val}%
                              </Button>
                            ))}
                          </div>
                        </div>
                      </div>
                        <AttachmentStrip items={attachments} onOpenImage={openImage} />
                      </div>
                      {/* Comments live in Overview (one place to read and reply, no tab switching) */}
                      <div className="space-y-4 pt-5 border-t border-border/60 min-w-0 lg:pt-0 lg:border-t-0 lg:border-l lg:pl-8 lg:sticky lg:top-0 lg:flex lg:flex-col lg:max-h-[calc(85vh-13rem)]" data-testid="overview-comments">
                        <Label className="text-muted-foreground text-xs uppercase tracking-wider">Comments ({comments.length})</Label>
                      {isLoadingComments ? (
                        <div className="flex items-center justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                      ) : (
                        <div ref={commentsListRef} className="space-y-6 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1" data-testid="comments-list">
                          {comments.length === 0 ? (
                            <p className="text-center text-muted-foreground py-8">No comments yet. Be the first to comment!</p>
                          ) : (
                            comments.map((comment: any) => (
                              <div key={comment.id} className="flex gap-4 group" data-testid={`comment-${comment.id}`}>
                                <Avatar className="h-8 w-8 mt-1">
                                  <AvatarFallback>{(comment.authorName || 'U').charAt(0)}</AvatarFallback>
                                </Avatar>
                                <div className="flex-1 min-w-0 space-y-1">
                                  <div className="flex items-center justify-between">
                                    <p className="text-sm font-medium">{comment.authorName || 'Unknown'}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {comment.createdAt ? format(new Date(comment.createdAt), 'MMM d, h:mm a') : ''}{comment.editedAt ? ' · edited' : ''}
                                    </p>
                                  </div>
                                  <div className="p-3 rounded-r-xl rounded-bl-xl bg-white/50 dark:bg-white/[0.08] text-sm border border-white/10 dark:border-white/10 shadow-sm space-y-2">
                                    {editingComment?.id === comment.id ? (
                                      <div className="space-y-2" data-testid={`comment-edit-box-${comment.id}`}>
                                        <Textarea value={editingComment!.text} onChange={(e) => setEditingComment({ id: comment.id, text: e.target.value })} className="macos-input min-h-[90px] text-base sm:text-sm" autoFocus data-testid="input-edit-comment" />
                                        <div className="flex gap-2 justify-end">
                                          <Button type="button" variant="outline" className="min-h-[44px] px-4" onClick={() => setEditingComment(null)}>Cancel</Button>
                                          <Button type="button" className="min-h-[44px] px-4" disabled={!editingComment!.text.trim() || editComment.isPending} onClick={() => editComment.mutate({ id: comment.id, body: editingComment!.text.trim() }, { onSuccess: () => setEditingComment(null) })} data-testid="button-save-comment"><Check className="h-4 w-4 mr-1.5" />Save</Button>
                                        </div>
                                      </div>
                                    ) : <MentionText body={comment.body} />}
                                    {comment.attachmentData && comment.attachmentName && (
                                      <div className="mt-2 pt-2 border-t border-white/20 dark:border-white/10">
                                        {(() => {
                                          const a: Attachment = { id: comment.id, name: comment.attachmentName, type: comment.attachmentType, url: comment.attachmentData, by: comment.authorName };
                                          return isImage(a) ? (
                                            <div className="space-y-1.5">
                                              <button type="button" onClick={() => openImage(a)} className="block" aria-label={`View ${a.name}`} data-testid="comment-image">
                                                <img src={a.url} alt={a.name} className="max-w-full max-h-48 rounded-lg border border-white/20 dark:border-white/10 cursor-zoom-in hover:opacity-90" />
                                              </button>
                                              <div className="flex items-center justify-between gap-2 min-w-0">
                                                <p className="text-xs text-muted-foreground flex items-center gap-1 min-w-0"><Image className="h-3 w-3 shrink-0" /><span className="truncate">{a.name}</span></p>
                                                <FileActions a={a} onView={() => openImage(a)} />
                                              </div>
                                            </div>
                                          ) : (
                                            <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-primary/10 text-sm min-w-0" data-testid="comment-file">
                                              <span className="flex items-center gap-2 min-w-0 text-primary"><FileText className="h-4 w-4 shrink-0" /><span className="truncate">{a.name}</span></span>
                                              <FileActions a={a} />
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    )}
                                  </div>
                                  {!comment.isSystem && editingComment?.id !== comment.id && (comment.authorId === (user as any)?.id || perms.manageAllRepeating(user as any)) && (
                                    <div className="flex items-center gap-1 pt-0.5" data-testid={`comment-actions-${comment.id}`}>
                                      {comment.authorId === (user as any)?.id && (
                                        <Button type="button" variant="ghost" size="sm" className="min-h-[40px] px-2.5 text-xs gap-1.5 text-muted-foreground" onClick={() => setEditingComment({ id: comment.id, text: comment.body })} data-testid={`edit-comment-${comment.id}`}><Pencil className="h-3.5 w-3.5" />Edit</Button>
                                      )}
                                      {confirmCommentDelete === comment.id ? (<>
                                        <Button type="button" variant="destructive" size="sm" className="min-h-[40px] px-3 text-xs" disabled={removeComment.isPending} onClick={() => { removeComment.mutate(comment.id); setConfirmCommentDelete(null); }} data-testid={`confirm-delete-comment-${comment.id}`}>Delete it</Button>
                                        <Button type="button" variant="ghost" size="sm" className="min-h-[40px] px-3 text-xs" onClick={() => setConfirmCommentDelete(null)}>Keep</Button>
                                      </>) : (
                                        <Button type="button" variant="ghost" size="sm" className="min-h-[40px] px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-destructive" onClick={() => setConfirmCommentDelete(comment.id)} data-testid={`delete-comment-${comment.id}`}><Trash2 className="h-3.5 w-3.5" />Delete</Button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      <div className="flex gap-4 items-start mt-4 pt-4 border-t border-white/10 dark:border-white/10 sticky bottom-0 z-10 -mx-4 px-4 pb-3 bg-background/95 backdrop-blur sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:px-0 lg:pb-0 lg:bg-transparent lg:backdrop-blur-none" data-testid="comment-box">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback>{userName.charAt(0)}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 gap-2 flex flex-col">
                          <MentionTextarea
                            placeholder="Write a comment... type @ to tag someone"
                            value={newComment}
                            onChange={setNewComment}
                            className="bg-white/40 dark:bg-white/[0.05] border-white/20 dark:border-white/10 min-h-[80px] resize-none"
                            data-testid="input-comment"
                          />

                          {commentAttachment && (
                            <div className="flex items-center gap-2 p-2 rounded-lg bg-primary/10 border border-primary/20">
                              {commentAttachment.type.startsWith('image/') ? (
                                <Image className="h-4 w-4 text-primary" />
                              ) : (
                                <FileText className="h-4 w-4 text-primary" />
                              )}
                              <span className="text-sm flex-1 truncate">{commentAttachment.name}</span>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                onClick={() => setCommentAttachment(null)}
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                          )}

                          <div className="flex justify-between items-center">
                            <label className="cursor-pointer">
                              <Input
                                type="file"
                                className="hidden"
                                accept="image/*,.pdf,.doc,.docx,.txt"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) setCommentAttachment(file);
                                }}
                                data-testid="input-comment-attachment"
                              />
                              <div className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors p-2 rounded-lg hover:bg-white/40 dark:hover:bg-white/10">
                                <Paperclip className="h-4 w-4" />
                                Attach file
                              </div>
                            </label>
                            <Button
                              size="sm"
                              className="gap-2"
                              onClick={handlePostComment}
                              disabled={(!newComment.trim() && !commentAttachment) || isPostingComment || isUploadingAttachment}
                              data-testid="button-post-comment"
                            >
                              {(isPostingComment || isUploadingAttachment) ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Send className="h-3 w-3" />
                              )}
                              {isUploadingAttachment ? "Uploading..." : "Post"}
                            </Button>
                          </div>
                        </div>
                      </div>
                      </div>
                    </TabsContent>


                    {isSalesStory && (
                      <TabsContent value="numbers" className="mt-0 outline-none max-w-2xl">
                        <SalesReportForm storyId={story.id} storyTitle={story.title} occurrenceDate={(story as any).occurrenceDate} canEdit={canWorkOn} />
                      </TabsContent>
                    )}
                    <TabsContent value="email-soon" className="mt-0 outline-none">
                      <div className="flex flex-col items-center justify-center text-center gap-2 py-16 text-muted-foreground" data-testid="email-coming-soon">
                        <Mail className="h-10 w-10 opacity-40" />
                        <p className="text-base font-medium text-foreground">Emailing clients is coming soon</p>
                        <p className="text-sm max-w-sm">You'll be able to draft and send emails about this story from here.</p>
                      </div>
                    </TabsContent>

                    {canEmail && (<>
                    <TabsContent value="email" className="mt-0 space-y-6 outline-none">
                      <div className="grid gap-4 p-4 sm:p-6 rounded-xl border border-white/20 dark:border-white/10 bg-white/30 dark:bg-white/[0.05]">
                        <div className="flex items-center justify-between">
                          <h3 className="font-medium flex items-center gap-2">
                            <Mail className="h-4 w-4 text-primary" />
                            Draft Email to Client
                          </h3>
                        </div>

                        <div className="space-y-4">
                          <div className="space-y-2">
                            <Label className="text-muted-foreground text-xs uppercase tracking-wider">
                              Notes to Include (optional)
                            </Label>
                            <Textarea
                              value={emailNotes}
                              onChange={(e) => setEmailNotes(e.target.value)}
                              placeholder="Add any specific points you want to mention in the email... (e.g., 'We completed the design phase', 'Need client approval on mockups', 'Schedule a call for next week')"
                              className="min-h-[80px] bg-white/60 dark:bg-white/[0.08] text-sm"
                              data-testid="input-email-notes"
                            />
                            <p className="text-xs text-muted-foreground">
                              The AI will use task details, progress, comments, and your notes to generate a professional email.
                            </p>
                          </div>

                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full gap-2 border-primary/20 hover:bg-primary/10"
                            onClick={handleGenerateDraft}
                            disabled={isGeneratingEmail}
                            data-testid="button-generate-draft"
                          >
                            {isGeneratingEmail ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Generating...
                              </>
                            ) : (
                              <>
                                <Wand2 className="h-4 w-4" />
                                Generate with AI
                              </>
                            )}
                          </Button>

                          {(draftSubject || draftBody) && (
                            <>
                              <Separator />
                              <div className="space-y-2">
                                <Label>Subject</Label>
                                <Input
                                  value={draftSubject}
                                  onChange={(e) => setDraftSubject(e.target.value)}
                                  placeholder="Subject line..."
                                  className="bg-white/60 dark:bg-white/[0.08]"
                                  data-testid="input-email-subject"
                                />
                              </div>
                              <div className="space-y-2">
                                <Label>Body</Label>
                                <Textarea
                                  value={draftBody}
                                  onChange={(e) => setDraftBody(e.target.value)}
                                  placeholder="Email content..."
                                  className="min-h-[200px] bg-white/60 dark:bg-white/[0.08] font-mono text-sm"
                                  data-testid="input-email-body"
                                />
                              </div>
                            </>
                          )}
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                          <Button
                            variant="ghost"
                            onClick={handleDiscardDraft}
                            data-testid="button-discard-draft"
                          >
                            Discard
                          </Button>
                          <Button
                            className="gap-2"
                            onClick={handleSendEmail}
                            disabled={isSendingEmail}
                            data-testid="button-send-email"
                          >
                            {isSendingEmail ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Send className="h-3 w-3" />
                            )}
                            Send Email
                          </Button>
                        </div>
                        <p className="text-xs text-muted-foreground text-center mt-2">
                          {client?.contactEmail
                            ? `This sends the email to ${client.contactEmail} and saves it to the email history.`
                            : "Add a contact email to this client before sending."}
                        </p>
                      </div>
                    </TabsContent>

                    <TabsContent value="emails" className="mt-0 space-y-4 outline-none">
                      {isLoadingSentEmails ? (
                        <div className="flex items-center justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                      ) : sentEmails.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                          <History className="h-12 w-12 mx-auto mb-3 opacity-50" />
                          <p>No emails sent yet.</p>
                          <p className="text-sm mt-1">Use the "Email Draft" tab to generate and save emails.</p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {sentEmails.map((email: any) => (
                            <div key={email.id} className="p-4 rounded-xl border border-white/20 dark:border-white/10 bg-white/30 dark:bg-white/[0.05]" data-testid={`email-${email.id}`}>
                              <div className="flex items-start justify-between mb-3">
                                <div className="flex items-center gap-2">
                                  <Mail className="h-4 w-4 text-primary" />
                                  <span className="font-medium text-sm">{email.subject}</span>
                                </div>
                                <span className="text-xs text-muted-foreground">
                                  {email.sentAt ? format(new Date(email.sentAt), 'MMM d, yyyy h:mm a') : ''}
                                </span>
                              </div>
                              <div className="text-xs text-muted-foreground mb-2">
                                To: {email.recipientName || 'Client'} {email.recipientEmail && `<${email.recipientEmail}>`}
                              </div>
                              <div className="p-3 rounded-lg bg-white/40 dark:bg-white/[0.05] text-sm whitespace-pre-wrap border border-white/10 dark:border-white/10">
                                {email.body}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </TabsContent>
                    </>)}
                  </div>
                </ScrollArea>
              </Tabs>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent className="macos-panel">
          <AlertDialogHeader>
            <AlertDialogTitle>{story.recurringTaskId ? "Delete this repeating task?" : "Delete Story"}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              {story.recurringTaskId ? (
                <div className="space-y-3 text-sm text-muted-foreground" data-testid="repeat-delete-choice">
                  <p>"{story.title}" repeats. What do you want to do?</p>
                  <p><b className="text-foreground">Delete for today only</b>: removes just {story.occurrenceDate ? `the ${story.occurrenceDate} copy` : "this copy"}. It comes back on its next day.</p>
                  <p>
                    <b className="text-foreground">Delete permanently</b>: stops the repeating task for everyone and removes its unfinished copies. Finished copies stay in history.
                    {!canStopForGood && <span className="block mt-1">Only {giverName === 'Someone' ? 'the person who set it up' : giverName} or a founder can do this.</span>}
                  </p>
                </div>
              ) : (
                <p>Are you sure you want to delete "{story.title}"? This will also delete all comments associated with this story. This action cannot be undone.</p>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={story.recurringTaskId ? "bg-amber-600 text-white hover:bg-amber-700" : "bg-destructive text-destructive-foreground hover:bg-destructive/90"}
              onClick={() => {
                deleteStory(story.id);
                setShowDeleteConfirm(false);
                onOpenChange(false);
              }}
              data-testid="button-confirm-delete-story"
            >
              {story.recurringTaskId ? "Delete for today only" : "Delete"}
            </AlertDialogAction>
            {story.recurringTaskId && canStopForGood && ruleOfStory && (
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  stopForGood(ruleOfStory.id);
                  setShowDeleteConfirm(false);
                  onOpenChange(false);
                }}
                data-testid="button-delete-for-good"
              >
                Delete permanently
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
