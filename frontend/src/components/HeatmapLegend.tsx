import React from 'react';
import { useGraphStore } from '@/stores/graphStore';

export const HeatmapLegend: React.FC = () => {
  const { isHeatmapVisible, attentionWeights } = useGraphStore();

  if (!isHeatmapVisible || Object.keys(attentionWeights).length === 0) {
    return null;
  }

  const gradient = 'linear-gradient(to right, #ffffd4, #fee391, #fec44f, #fe9929, #ec7014, #cc4c02, #8c2d04)';

  return (
    <div className="bg-white p-2 rounded-lg shadow-md flex items-center space-x-2">
      <span className="text-sm font-medium text-gray-600">Low</span>
      <div
        className="w-24 h-4 rounded"
        style={{ background: gradient }}
      />
      <span className="text-sm font-medium text-gray-600">High</span>
    </div>
  );
};
