'use client';
import ProjectWorkspace from '@/components/wings-shopping-v2/ProjectWorkspace';
import '../../../wings-shopping-v2/wings-shopping-v2.css';

/** 썰 목록 화면과 같은 틀(light-keep wings-shopping-v2)로 감싸야 글자·버튼 색이 맞다 */
export default function StoryShoppingV2ProjectPage({ params }: { params: { id: string } }) {
  return (
    <div className="light-keep wings-shopping-v2 mx-auto max-w-6xl overflow-x-hidden p-4" style={{ background: 'transparent' }}>
      <ProjectWorkspace projectId={params.id} />
    </div>
  );
}
