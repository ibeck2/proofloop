import MypageSidebar from "@/components/MypageSidebar";
import MypageMobileTabs from "@/components/MypageMobileTabs";

export default function MypageLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-mist text-graphite font-body min-h-screen">
      <div className="flex min-h-screen">
        <MypageSidebar />
        <div className="flex-1 flex flex-col min-w-0 min-h-screen">
          <MypageMobileTabs />
          <div className="flex-1 min-h-0">{children}</div>
        </div>
      </div>
    </div>
  );
}
