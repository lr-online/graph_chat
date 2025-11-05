import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SidebarProps {
  children: React.ReactNode;
  isCollapsed: boolean;
  setIsCollapsed: (isCollapsed: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ children, isCollapsed, setIsCollapsed }) => {
  return (
    <div
      className={cn(
        'bg-white border-r border-gray-200 flex flex-col transition-all duration-300 ease-in-out h-full',
        isCollapsed ? 'w-0' : 'w-96'
      )}
    >
      <div className="flex-grow flex flex-col overflow-hidden">
        {children}
      </div>
    </div>
  );
};
