"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TRAVEL_MAX_HASHTAGS, type TravelPublishMeta } from "@/lib/travel-shorts/types";
import { inputClass, labelClass, textareaClass } from "./travel-ui";

/** 입력 중에는 글자 그대로 두고, 포커스를 벗어날 때 태그 배열로 정리 */
function HashtagInput({
  id,
  tags,
  onCommit,
}: {
  id?: string;
  tags: string[];
  onCommit: (tags: string[]) => void;
}) {
  const [text, setText] = useState(() => tags.map((h) => `#${h}`).join(" "));
  return (
    <Input
      id={id}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const next = text
          .split(/[\s,]+/)
          .map((h) => h.replace(/^#+/, ""))
          .filter(Boolean)
          .slice(0, TRAVEL_MAX_HASHTAGS);
        setText(next.map((h) => `#${h}`).join(" "));
        onCommit(next);
      }}
      className={inputClass}
    />
  );
}

/** 인스타에 올릴 글 (본문·해시태그) 고치기 */
export function PostEditor({
  publish,
  onChange,
}: {
  publish: TravelPublishMeta;
  onChange: (next: Partial<TravelPublishMeta>) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="post-caption" className={labelClass}>
          본문
        </Label>
        <Textarea
          id="post-caption"
          value={publish.caption}
          rows={9}
          onChange={(e) => onChange({ caption: e.target.value })}
          className={textareaClass}
        />
      </div>
      <div>
        <Label htmlFor="post-hashtags" className={labelClass}>
          해시태그 (띄어쓰기로 구분, {TRAVEL_MAX_HASHTAGS}개까지)
        </Label>
        <HashtagInput
          id="post-hashtags"
          key={publish.hashtags.join(" ")}
          tags={publish.hashtags}
          onCommit={(hashtags) => onChange({ hashtags })}
        />
      </div>
    </div>
  );
}
