"use client";

import { WorklyLoader } from "@/components/shared/workly-loader";
import { useState } from "react";
import { MessageSquare, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { submitFeedbackAction } from "@/lib/feedback/actions";
import { usePathname } from "next/navigation";

/**
 * `inline` is the version in the phone menu. On a phone the floating
 * bubble sat over the bottom-left of every page, on top of text and
 * buttons; there it lives in the menu instead.
 */
export function FeedbackButton({ inline = false }: { inline?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [type, setType] = useState("GENERAL");
  const [message, setMessage] = useState("");
  const pathname = usePathname();

  const handleSubmit = async () => {
    if (!message.trim()) return;
    setLoading(true);
    setSubmitError(null);
    const result = await submitFeedbackAction({ type, message, url: pathname });
    setLoading(false);
    if (result?.error) {
      setSubmitError("Couldn't send that - please try again in a moment.");
      return;
    }
    setSuccess(true);
    setTimeout(() => {
      setOpen(false);
      setTimeout(() => {
        setSuccess(false);
        setMessage("");
      }, 300);
    }, 2000);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {inline ? (
          <Button variant="ghost" className="h-9 w-full justify-start gap-2.5 px-2.5 text-sm font-normal text-sidebar-foreground/80">
            <MessageSquare className="size-4" />
            Send feedback
          </Button>
        ) : (
          <Button
            variant="outline"
            size="icon"
            aria-label="Send feedback"
            title="Send feedback"
            // Quiet on purpose: one loud floating button (Ask Work-ly) is enough.
            className="fixed bottom-5 left-4 z-50 hidden size-10 rounded-full bg-card text-muted-foreground shadow-md hover:text-foreground md:inline-flex md:left-[264px]"
          >
            <MessageSquare className="size-5" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Beta Feedback</DialogTitle>
          <DialogDescription>
            Help us improve Work-ly. Found a bug or have a suggestion? Let us know.
          </DialogDescription>
        </DialogHeader>
        {success ? (
          <div className="flex flex-col items-center justify-center py-8 text-success gap-3">
            <CheckCircle2 className="size-10" />
            <p className="font-medium text-foreground">Thanks for the feedback!</p>
          </div>
        ) : (
          <div className="grid gap-4 py-4">
            {submitError && (
              <p className="text-sm text-destructive">{submitError}</p>
            )}
            <Select value={type} onValueChange={setType}>
              <SelectTrigger>
                <SelectValue placeholder="What kind of feedback?" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="BUG">Report a Bug</SelectItem>
                <SelectItem value="FEATURE_REQUEST">Feature Request</SelectItem>
                <SelectItem value="GENERAL">General Feedback</SelectItem>
              </SelectContent>
            </Select>
            <Textarea
              placeholder="What happened or what could be better?"
              className="min-h-[120px]"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <Button onClick={handleSubmit} disabled={loading || !message.trim()} className="w-full">
              {loading && <WorklyLoader className="mr-2 size-4 animate-spin" />}
              Submit Feedback
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
