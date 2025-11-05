import React from 'react';
import { useGraphStore } from '@/stores/graphStore';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';

export const TimelineSlider: React.FC = () => {
  const {
    isReplayMode,
    replayTimeRange,
    replayTimestamp,
    setReplayTimestamp,
  } = useGraphStore();

  if (!isReplayMode || !replayTimeRange.start || !replayTimeRange.end) {
    return null;
  }

  const startTime = new Date(replayTimeRange.start).getTime();
  const endTime = new Date(replayTimeRange.end).getTime();
  const currentValue = replayTimestamp ? new Date(replayTimestamp).getTime() : endTime;

  const handleSliderChange = (value: number[]) => {
    const newTimestamp = new Date(value[0]).toISOString();
    setReplayTimestamp(newTimestamp);
  };

  return (
    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 w-2/3 max-w-4xl bg-white p-4 rounded-lg shadow-lg flex items-center space-x-4">
      <Label htmlFor="timeline-slider" className="font-bold">Replay Timeline</Label>
      <Slider
        id="timeline-slider"
        min={startTime}
        max={endTime}
        step={1000} // 1 second step
        value={[currentValue]}
        onValueChange={handleSliderChange}
      />
      <div className="text-sm text-gray-600 min-w-[150px] text-center">
        {new Date(currentValue).toLocaleString()}
      </div>
    </div>
  );
};
