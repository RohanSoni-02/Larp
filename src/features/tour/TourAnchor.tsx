import { useEffect, useRef } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import type { TourTargetId } from './steps';

export type TourRect = { x: number; y: number; width: number; height: number };

const anchors = new Map<TourTargetId, HostInstance>();

/**
 * Drop inside any positioned element the tour should point at. It fills its
 * parent without taking touches or changing layout.
 */
export function TourAnchor({ id }: { id: TourTargetId }) {
  const ref = useRef<HostInstance>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    anchors.set(id, node);
    return () => {
      if (anchors.get(id) === node) anchors.delete(id);
    };
  }, [id]);
  return <View ref={ref} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />;
}

/** Window-space frame of a mounted anchor, or null when it isn't on screen. */
export function measureAnchor(id: TourTargetId): Promise<TourRect | null> {
  const node = anchors.get(id);
  if (!node) return Promise.resolve(null);
  return new Promise((resolve) => {
    node.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
  });
}
