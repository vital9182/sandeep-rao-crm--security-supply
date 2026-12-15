import { useState } from "react";
import { Loader2, Send } from "lucide-react";
import { useLeadComments, useCreateLeadComment } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";

/** The running notes on a lead (calls, updates, next steps). */
export function LeadNotes({ leadId }: { leadId: string }) {
  const { data: comments = [], isLoading } = useLeadComments(leadId);
  const { mutate: createComment, isPending } = useCreateLeadComment();
  const [newComment, setNewComment] = useState("");

  const handlePost = () => {
    if (!newComment.trim()) return;
    createComment({ leadId, body: newComment.trim() }, {
      onSuccess: () => setNewComment("")
    });
  };

  return (
    <div className="flex flex-col h-[400px]">
      <ScrollArea className="flex-1 pr-4 mb-4">
        {isLoading ? (
          <div className="flex justify-center p-4"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : comments.length === 0 ? (
          <div className="text-center text-muted-foreground p-4 text-sm">No notes yet. Be the first to add one!</div>
        ) : (
          <div className="space-y-4">
            {comments.map((comment: any) => (
              <div key={comment.id} className="flex gap-3">
                <Avatar className="h-8 w-8 mt-1">
                  <AvatarFallback>{comment.authorName?.charAt(0) || 'U'}</AvatarFallback>
                </Avatar>
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold">{comment.authorName}</p>
                    <span className="text-xs text-muted-foreground">
                      {new Date(comment.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-sm bg-background/90 text-foreground p-3 rounded-md border shadow-sm whitespace-pre-wrap">
                    {comment.body}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>
      <div className="flex gap-2 items-end border-t border-border pt-4">
        <Textarea
          placeholder="Add a note or update..."
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          className="min-h-[60px] resize-none bg-background/50"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handlePost();
            }
          }}
        />
        <Button onClick={handlePost} disabled={isPending || !newComment.trim()} aria-label="Add note" className="h-[60px] w-[60px] shrink-0 rounded-xl">
          {isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
        </Button>
      </div>
    </div>
  );
}
