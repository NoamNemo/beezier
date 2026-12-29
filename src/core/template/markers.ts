import { AR } from '../../vendor/aruco.js';
export const DICT = 'ARUCO_MIP_36h12';
let dict: any;
/** 8×8 grid of a marker, true = black. */
export function markerGrid(id: number): boolean[][] {
  dict ??= new AR.Dictionary(DICT);
  const code: string = dict.codeList[id], n = 6;
  return Array.from({ length: n + 2 }, (_, y) => Array.from({ length: n + 2 }, (_, x) => (x === 0 || y === 0 || x === n + 1 || y === n + 1 ? true : code[(y - 1) * n + x - 1] !== '1')));
}
