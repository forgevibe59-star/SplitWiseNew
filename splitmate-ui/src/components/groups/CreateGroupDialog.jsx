import { useState, useEffect } from "react";
import { api } from "@/api/splitmateApi";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, X, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

const CATEGORIES = [
  { value: "trip", label: "🧳 Trip" },
  { value: "friends", label: "👫 Friends" },
  { value: "roommates", label: "🏠 Roommates" },
  { value: "family", label: "👨‍👩‍👧 Family" },
  { value: "work", label: "💼 Work" },
  { value: "other", label: "📁 Other" },
];

export default function CreateGroupDialog({ open, onOpenChange, editGroup }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("friends");
  const [members, setMembers] = useState([""]);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (editGroup) {
      setName(editGroup.name || "");
      setDescription(editGroup.description || "");
      setCategory(editGroup.category || "friends");
      const otherMembers = (editGroup.members || []).filter((m) => m !== editGroup.created_by);
      setMembers(otherMembers.length > 0 ? otherMembers : [""]);
    } else {
      setName("");
      setDescription("");
      setCategory("friends");
      setMembers([""]);
    }
  }, [editGroup, open]);

  const addMember = () => setMembers([...members, ""]);
  const removeMember = (idx) => setMembers(members.filter((_, i) => i !== idx));
  const updateMember = (idx, val) => {
    const updated = [...members];
    updated[idx] = val;
    setMembers(updated);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Group name is required");
      return;
    }

    setSaving(true);
    const currentUser = await api.auth.me();
    const memberEmails = members.filter((m) => m.trim()).map((m) => m.trim().toLowerCase());
    const allMembers = [currentUser.email, ...memberEmails.filter((m) => m !== currentUser.email)];

    const memberNamesMap = {};
    memberNamesMap[currentUser.email] = currentUser.full_name || currentUser.email.split("@")[0];
    memberEmails.forEach((m) => {
      if (!memberNamesMap[m]) memberNamesMap[m] = m.split("@")[0];
    });

    const data = {
      name: name.trim(),
      description: description.trim(),
      category,
      members: allMembers,
      member_names: memberNamesMap,
      currency: "₹",
    };

    if (editGroup) {
      await api.entities.Group.update(editGroup.id, data);
      toast.success("Group updated");
    } else {
      await api.entities.Group.create(data);
      toast.success("Group created");
    }

    queryClient.invalidateQueries({ queryKey: ["groups"] });
    setSaving(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editGroup ? "Edit Group" : "Create Group"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <div>
            <Label>Group Name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Goa Trip 2025" className="mt-1.5" />
          </div>
          <div>
            <Label>Description</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional description" className="mt-1.5" />
          </div>
          <div>
            <Label>Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Members (email)</Label>
            <p className="text-xs text-muted-foreground mb-2">You'll be added automatically</p>
            <div className="space-y-2">
              {members.map((m, idx) => (
                <div key={idx} className="flex gap-2">
                  <Input
                    value={m}
                    onChange={(e) => updateMember(idx, e.target.value)}
                    placeholder="member@email.com"
                    type="email"
                  />
                  {members.length > 1 && (
                    <Button variant="ghost" size="icon" onClick={() => removeMember(idx)}>
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={addMember} className="gap-1">
                <Plus className="h-3 w-3" /> Add member
              </Button>
            </div>
          </div>
          <Button onClick={handleSave} disabled={saving} className="w-full rounded-xl">
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {editGroup ? "Update Group" : "Create Group"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}