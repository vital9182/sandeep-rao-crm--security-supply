import { DragDropContext, Droppable, DropResult } from "@hello-pangea/dnd";
import type { Story } from "@shared/schema";
import { partyId } from "@shared/party";

export type KanbanStatus = 'To Do' | 'In Progress' | 'Blocked' | 'Review' | 'Done';
import { StoryCard } from "./StoryCard";
import { cn } from "@/lib/utils";
import { useState, useMemo, useEffect, useRef } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";

interface KanbanBoardProps {
  stories: Story[];
  onStoryMove: (storyId: string, newStatus: KanbanStatus) => void;
  onStoryClick: (story: Story) => void;
  clients?: { id: string; name: string }[];
}

const COLUMNS: KanbanStatus[] = ['To Do', 'In Progress', 'Blocked', 'Review', 'Done'];

export function KanbanBoard({ stories, onStoryMove, onStoryClick, clients = [] }: KanbanBoardProps) {
  const [localStories, setLocalStories] = useState(stories);
  const pendingMoves = useRef<Set<string>>(new Set());

  // Create a client lookup map for fast access
  const clientMap = useMemo(() => {
    return new Map(clients.map(c => [c.id, c.name]));
  }, [clients]);

  // Sync with props, but preserve pending optimistic updates
  useEffect(() => {
    setLocalStories(prevLocal => {
      return stories.map(story => {
        // If this story has a pending move, keep our local version
        if (pendingMoves.current.has(story.id)) {
          const localVersion = prevLocal.find(s => s.id === story.id);
          if (localVersion) {
            // Check if server caught up
            if (localVersion.status === story.status) {
              pendingMoves.current.delete(story.id);
            }
            return localVersion;
          }
        }
        return story;
      });
    });
  }, [stories]);

  const onDragEnd = (result: DropResult) => {
    const { destination, source, draggableId } = result;

    if (!destination) return;
    if (
      destination.droppableId === source.droppableId &&
      destination.index === source.index
    ) {
      return;
    }

    const newStatus = destination.droppableId as KanbanStatus;

    // Mark as pending
    pendingMoves.current.add(draggableId);

    // Optimistic update - instant!
    setLocalStories(prev =>
      prev.map(s => s.id === draggableId ? { ...s, status: newStatus } : s)
    );

    // Trigger API call
    onStoryMove(draggableId, newStatus);
  };

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="flex h-full gap-4 overflow-x-auto pb-3 snap-x snap-mandatory sm:snap-none visible-scrollbar items-start">
        {COLUMNS.map((status) => {
          const columnStories = localStories.filter((s: Story) => s.status === status);

          return (
            <div key={status} className="min-w-[280px] w-[85vw] sm:w-[300px] flex flex-col snap-center shrink-0 h-full">
              {/* Column Header */}
              <div className="flex items-center justify-between mb-3 px-2 shrink-0">
                <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                  <span className={cn(
                    "w-2 h-2 rounded-full",
                    status === 'To Do' ? "bg-slate-400" :
                      status === 'In Progress' ? "bg-blue-500" :
                        status === 'Blocked' ? "bg-red-500" :
                          status === 'Review' ? "bg-yellow-500" :
                            "bg-green-500"
                  )} />
                  {status}
                </h3>
                <span className="bg-white/40 dark:bg-white/[0.05] px-2 py-0.5 rounded-full text-xs font-medium text-muted-foreground">
                  {columnStories.length}
                </span>
              </div>

              {/* Droppable zone — internal scroll for stories, hidden scrollbar */}
              <Droppable droppableId={status}>
                {(provided, snapshot) => (
                  <div
                    {...provided.droppableProps}
                    ref={provided.innerRef}
                    className={cn(
                      "rounded-xl p-2 min-h-[120px] transition-colors flex-1 overflow-y-auto no-scrollbar flex flex-col gap-3",
                      snapshot.isDraggingOver
                        ? "bg-primary/10 ring-2 ring-primary/20"
                        : "bg-white/20 dark:bg-black/20"
                    )}
                  >
                    {columnStories.map((story: Story, index: number) => (
                      <StoryCard
                        key={story.id}
                        story={story}
                        index={index}
                        onClick={onStoryClick}
                        clientName={clientMap.get(partyId(story))}
                      />
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </div>
          );
        })}
      </div>
    </DragDropContext>
  );
}
