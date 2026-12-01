import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setPicValues } from "@/lib/userAccessEdit";

interface Props {
  modules: string[];
  onChange: (modules: string[]) => void;
}

export default function PicUserDisplaySelect({ modules, onChange }: Props) {
  return (
    <div className="space-y-2">
      <Label htmlFor="pic-user-display">Valores no PIC</Label>
      <Select value={modules.includes("pic_percentual") ? "percentual" : "valores"} onValueChange={value => onChange(setPicValues(modules, value === "valores"))}>
        <SelectTrigger id="pic-user-display"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="valores">Mostrar valores em R$ e percentuais</SelectItem>
          <SelectItem value="percentual">Somente percentuais (sem R$)</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}