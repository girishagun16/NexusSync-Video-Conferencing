import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import {
  Pencil,
  Highlighter,
  Eraser,
  Square,
  Circle,
  Minus,
  MoveRight,
  Type,
  StickyNote,
  RotateCcw,
  RotateCw,
  Trash2,
  Download,
  MousePointer
} from 'lucide-react';
import { WhiteboardElement, WhiteboardTool, PeerCursor, User } from '../types';

interface WhiteboardProps {
  socket: Socket | null;
  roomId: string;
  currentUser: User | null;
  initialElements?: WhiteboardElement[];
  onClose?: () => void;
  isStageMode?: boolean;
}

const COLOR_PALETTE = [
  '#ffffff',
  '#94a3b8',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#000000'
];

export const Whiteboard: React.FC<WhiteboardProps> = ({
  socket,
  roomId,
  currentUser,
  initialElements = [],
  onClose,
  isStageMode = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Tools state
  const [activeTool, setActiveTool] = useState<WhiteboardTool>('pen');
  const [currentColor, setCurrentColor] = useState<string>('#3b82f6');
  const [strokeWidth, setStrokeWidth] = useState<number>(4);

  // Drawing state
  const [elements, setElements] = useState<WhiteboardElement[]>(initialElements);
  const [history, setHistory] = useState<WhiteboardElement[][]>([]);
  const [redoStack, setRedoStack] = useState<WhiteboardElement[][]>([]);
  const [peerCursors, setPeerCursors] = useState<Map<string, PeerCursor>>(new Map());

  // Interaction tracking refs to prevent re-render lags
  const isDrawingRef = useRef<boolean>(false);
  const currentElementRef = useRef<WhiteboardElement | null>(null);
  const isRemoteUpdateRef = useRef<boolean>(false);
  const elementsRef = useRef<WhiteboardElement[]>(initialElements);
  elementsRef.current = elements;

  // Active sticky note or text input
  const [textInputPos, setTextInputPos] = useState<{ x: number; y: number; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  // Redraw full canvas
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Reset transform and clear
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Grid dots background for engineering / collaboration aesthetic
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    const dotSpacing = 30;
    for (let x = 15; x < canvas.width; x += dotSpacing) {
      for (let y = 15; y < canvas.height; y += dotSpacing) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Render elements list
    const all = [...elementsRef.current];
    if (currentElementRef.current) {
      all.push(currentElementRef.current);
    }

    all.forEach(el => {
      ctx.save();
      ctx.strokeStyle = el.color;
      ctx.fillStyle = el.color;
      ctx.lineWidth = el.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (el.tool === 'highlighter') {
        ctx.globalAlpha = 0.4;
      }

      if (el.tool === 'pen' || el.tool === 'highlighter' || el.tool === 'eraser') {
        if (el.tool === 'eraser') {
          ctx.strokeStyle = '#0f172a'; // Erase with background color
        }
        if (el.points && el.points.length > 0) {
          ctx.beginPath();
          ctx.moveTo(el.points[0].x, el.points[0].y);
          for (let i = 1; i < el.points.length; i++) {
            ctx.lineTo(el.points[i].x, el.points[i].y);
          }
          ctx.stroke();
        }
      } else if (el.tool === 'line') {
        if (el.x !== undefined && el.y !== undefined && el.widthBox !== undefined && el.heightBox !== undefined) {
          ctx.beginPath();
          ctx.moveTo(el.x, el.y);
          ctx.lineTo(el.x + el.widthBox, el.y + el.heightBox);
          ctx.stroke();
        }
      } else if (el.tool === 'arrow') {
        if (el.x !== undefined && el.y !== undefined && el.widthBox !== undefined && el.heightBox !== undefined) {
          const fromX = el.x;
          const fromY = el.y;
          const toX = el.x + el.widthBox;
          const toY = el.y + el.heightBox;

          // Shaft
          ctx.beginPath();
          ctx.moveTo(fromX, fromY);
          ctx.lineTo(toX, toY);
          ctx.stroke();

          // Arrowhead
          const angle = Math.atan2(toY - fromY, toX - fromX);
          const headLen = Math.max(12, el.width * 2.5);
          ctx.beginPath();
          ctx.moveTo(toX, toY);
          ctx.lineTo(toX - headLen * Math.cos(angle - Math.PI / 6), toY - headLen * Math.sin(angle - Math.PI / 6));
          ctx.moveTo(toX, toY);
          ctx.lineTo(toX - headLen * Math.cos(angle + Math.PI / 6), toY - headLen * Math.sin(angle + Math.PI / 6));
          ctx.stroke();
        }
      } else if (el.tool === 'rectangle') {
        if (el.x !== undefined && el.y !== undefined && el.widthBox !== undefined && el.heightBox !== undefined) {
          ctx.beginPath();
          ctx.rect(el.x, el.y, el.widthBox, el.heightBox);
          ctx.stroke();
        }
      } else if (el.tool === 'circle') {
        if (el.x !== undefined && el.y !== undefined && el.widthBox !== undefined && el.heightBox !== undefined) {
          const radiusX = Math.abs(el.widthBox) / 2;
          const radiusY = Math.abs(el.heightBox) / 2;
          const centerX = el.x + el.widthBox / 2;
          const centerY = el.y + el.heightBox / 2;
          ctx.beginPath();
          ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (el.tool === 'text') {
        if (el.x !== undefined && el.y !== undefined && el.text) {
          ctx.font = `600 ${Math.max(14, el.width * 4)}px sans-serif`;
          ctx.fillText(el.text, el.x, el.y);
        }
      } else if (el.tool === 'sticky') {
        if (el.x !== undefined && el.y !== undefined) {
          const w = Math.max(140, el.widthBox || 160);
          const h = Math.max(110, el.heightBox || 120);

          // Card shadow
          ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetX = 3;
          ctx.shadowOffsetY = 4;

          ctx.fillStyle = el.color;
          ctx.beginPath();
          ctx.roundRect(el.x, el.y, w, h, 8);
          ctx.fill();

          ctx.shadowColor = 'transparent';
          ctx.fillStyle = '#1e293b';
          ctx.font = '500 14px sans-serif';

          // Word wrap sticky text
          if (el.text) {
            const lines = el.text.split('\n');
            let lineY = el.y + 24;
            for (const line of lines) {
              ctx.fillText(line, el.x + 12, lineY, w - 24);
              lineY += 18;
            }
          }

          // Author pill tag
          ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
          ctx.beginPath();
          ctx.roundRect(el.x + 8, el.y + h - 22, 90, 16, 4);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 9px sans-serif';
          ctx.fillText(`by ${el.userName.slice(0, 10)}`, el.x + 12, el.y + h - 10);
        }
      }
      ctx.restore();
    });
  }, []);

  // Window resize observer to adapt canvas resolution
  useEffect(() => {
    const handleResize = () => {
      if (!canvasRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      canvasRef.current.width = rect.width;
      canvasRef.current.height = rect.height;
      redrawCanvas();
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [redrawCanvas]);

  // Redraw on elements update
  useEffect(() => {
    redrawCanvas();
  }, [elements, redrawCanvas]);

  // Socket sync listeners
  useEffect(() => {
    if (!socket) return;

    const handleWhiteboardSync = (payload: { type: string; element?: WhiteboardElement; elements?: WhiteboardElement[] }) => {
      isRemoteUpdateRef.current = true;
      if (payload.type === 'add' && payload.element) {
        setElements(prev => {
          if (prev.some(e => e.id === payload.element!.id)) return prev;
          return [...prev, payload.element!];
        });
      } else if (payload.type === 'update' && payload.element) {
        setElements(prev => {
          const idx = prev.findIndex(e => e.id === payload.element!.id);
          if (idx !== -1) {
            const copy = [...prev];
            copy[idx] = payload.element!;
            return copy;
          }
          return [...prev, payload.element!];
        });
      } else if (payload.type === 'clear') {
        setElements([]);
      } else if (payload.type === 'batch' && payload.elements) {
        setElements(payload.elements);
      }
      isRemoteUpdateRef.current = false;
    };

    const handlePeerCursor = (cursor: PeerCursor) => {
      setPeerCursors(prev => {
        const next = new Map(prev);
        next.set(cursor.socketId, { ...cursor, lastActive: Date.now() });
        return next;
      });
    };

    socket.on('whiteboard:synced', handleWhiteboardSync);
    socket.on('whiteboard:peer-cursor', handlePeerCursor);

    return () => {
      socket.off('whiteboard:synced', handleWhiteboardSync);
      socket.off('whiteboard:peer-cursor', handlePeerCursor);
    };
  }, [socket]);

  // Cursor cleanup interval
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      setPeerCursors(prev => {
        let changed = false;
        const next = new Map(prev);
        for (const [id, c] of next.entries()) {
          if (now - c.lastActive > 5000) {
            next.delete(id);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  // Mouse / Pointer coordinates helper
  const getCoordinates = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  // Pointer Down handler
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTool === 'select') return;
    const { x, y } = getCoordinates(e);

    // If sticky note or text tool, open text input
    if (activeTool === 'text' || activeTool === 'sticky') {
      setTextInputPos({ x, y, text: '' });
      return;
    }

    isDrawingRef.current = true;
    const newId = 'wb_' + Math.random().toString(36).substring(2, 9);

    const newElement: WhiteboardElement = {
      id: newId,
      tool: activeTool,
      color: currentColor,
      width: activeTool === 'highlighter' ? strokeWidth * 3 : strokeWidth,
      points: [{ x, y }],
      x,
      y,
      widthBox: 0,
      heightBox: 0,
      userId: currentUser?.id || 'anon',
      userName: currentUser?.displayName || 'User'
    };

    currentElementRef.current = newElement;
    redrawCanvas();
  };

  // Pointer Move handler
  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getCoordinates(e);

    // Broadcast cursor position to peers (throttled)
    if (socket && Math.random() > 0.4) {
      socket.emit('whiteboard:cursor', {
        userId: currentUser?.id,
        name: currentUser?.displayName || 'User',
        color: currentUser?.avatarColor || '#3b82f6',
        x,
        y
      });
    }

    if (!isDrawingRef.current || !currentElementRef.current) return;

    const el = currentElementRef.current;
    if (el.tool === 'pen' || el.tool === 'highlighter' || el.tool === 'eraser') {
      el.points = el.points || [];
      el.points.push({ x, y });
    } else {
      el.widthBox = x - (el.x || 0);
      el.heightBox = y - (el.y || 0);
    }

    redrawCanvas();
  };

  // Pointer Up handler
  const handlePointerUp = () => {
    if (!isDrawingRef.current || !currentElementRef.current) return;
    isDrawingRef.current = false;
    const completedElement = currentElementRef.current;
    currentElementRef.current = null;

    // Save previous state to history for undo
    setHistory(prev => [...prev, elements]);
    setRedoStack([]);

    const updated = [...elements, completedElement];
    setElements(updated);
    redrawCanvas();

    // Broadcast to server
    if (socket) {
      socket.emit('whiteboard:action', {
        type: 'add',
        element: completedElement
      });
    }
  };

  // Commit text or sticky note
  const handleCommitText = (text: string) => {
    if (!textInputPos || !text.trim()) {
      setTextInputPos(null);
      return;
    }

    const newElement: WhiteboardElement = {
      id: 'wb_' + Math.random().toString(36).substring(2, 9),
      tool: activeTool,
      color: activeTool === 'sticky' ? '#fef08a' : currentColor,
      width: strokeWidth,
      x: textInputPos.x,
      y: textInputPos.y,
      widthBox: 160,
      heightBox: 120,
      text: text.trim(),
      userId: currentUser?.id || 'anon',
      userName: currentUser?.displayName || 'User'
    };

    setHistory(prev => [...prev, elements]);
    setRedoStack([]);
    const updated = [...elements, newElement];
    setElements(updated);
    setTextInputPos(null);
    redrawCanvas();

    if (socket) {
      socket.emit('whiteboard:action', {
        type: 'add',
        element: newElement
      });
    }
  };

  // Undo
  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setRedoStack(prev => [...prev, elements]);
    setHistory(prev => prev.slice(0, -1));
    setElements(previous);

    if (socket) {
      socket.emit('whiteboard:action', {
        type: 'batch',
        elements: previous
      });
    }
  };

  // Redo
  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistory(prev => [...prev, elements]);
    setRedoStack(prev => prev.slice(0, -1));
    setElements(next);

    if (socket) {
      socket.emit('whiteboard:action', {
        type: 'batch',
        elements: next
      });
    }
  };

  // Clear Board
  const handleClear = () => {
    setConfirmClear(true);
  };

  const confirmClearBoard = () => {
    setHistory(prev => [...prev, elements]);
    setElements([]);
    setConfirmClear(false);
    if (socket) {
      socket.emit('whiteboard:action', { type: 'clear' });
    }
  };

  // Export as PNG
  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `NexusSync-Whiteboard-${roomId}-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-col bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl select-none ${
        isStageMode ? 'w-full h-full min-h-[500px]' : 'w-full h-full min-h-[420px]'
      }`}
    >
      {/* Top Floating Whiteboard Toolbar */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 p-1.5 bg-slate-950/85 backdrop-blur-md border border-slate-700/60 rounded-xl shadow-xl">
        <button
          onClick={() => setActiveTool('select')}
          title="Select / Hand Pointer"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'select' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <MousePointer className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('pen')}
          title="Pen (Freehand)"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'pen' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('highlighter')}
          title="Highlighter"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'highlighter' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Highlighter className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('line')}
          title="Line"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'line' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('arrow')}
          title="Arrow"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'arrow' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <MoveRight className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('rectangle')}
          title="Rectangle"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'rectangle' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Square className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('circle')}
          title="Circle"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'circle' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Circle className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('sticky')}
          title="Sticky Note"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'sticky' ? 'bg-amber-500 text-slate-900' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <StickyNote className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('text')}
          title="Text"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'text' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Type className="w-4 h-4" />
        </button>
        <button
          onClick={() => setActiveTool('eraser')}
          title="Eraser"
          className={`p-2 rounded-lg transition-colors ${
            activeTool === 'eraser' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Eraser className="w-4 h-4" />
        </button>

        <div className="h-5 w-px bg-slate-700 mx-1" />

        {/* Color Palette */}
        <div className="flex items-center gap-1">
          {COLOR_PALETTE.slice(0, 6).map(color => (
            <button
              key={color}
              onClick={() => setCurrentColor(color)}
              className={`w-5 h-5 rounded-full border border-slate-600 transition-transform ${
                currentColor === color ? 'scale-125 ring-2 ring-indigo-400' : 'hover:scale-110'
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
          <input
            type="color"
            value={currentColor}
            onChange={e => setCurrentColor(e.target.value)}
            className="w-5 h-5 rounded-full cursor-pointer bg-transparent border-0 opacity-80 hover:opacity-100"
            title="Custom Color"
          />
        </div>

        <div className="h-5 w-px bg-slate-700 mx-1" />

        {/* Stroke width */}
        <div className="flex items-center gap-1 px-1">
          {[2, 4, 8].map(w => (
            <button
              key={w}
              onClick={() => setStrokeWidth(w)}
              className={`w-5 h-5 rounded flex items-center justify-center text-xs ${
                strokeWidth === w ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <span
                className="bg-current rounded-full"
                style={{ width: `${w + 2}px`, height: `${w + 2}px` }}
              />
            </button>
          ))}
        </div>

        <div className="h-5 w-px bg-slate-700 mx-1" />

        {/* Undo/Redo & Actions */}
        <button
          onClick={handleUndo}
          disabled={history.length === 0}
          title="Undo"
          className="p-2 rounded-lg text-slate-300 hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          onClick={handleRedo}
          disabled={redoStack.length === 0}
          title="Redo"
          className="p-2 rounded-lg text-slate-300 hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <RotateCw className="w-4 h-4" />
        </button>
        <button
          onClick={handleClear}
          title="Clear Board"
          className="p-2 rounded-lg text-rose-400 hover:bg-rose-950/50"
        >
          <Trash2 className="w-4 h-4" />
        </button>
        <button
          onClick={handleDownload}
          title="Download Board as PNG"
          className="p-2 rounded-lg text-emerald-400 hover:bg-emerald-950/50"
        >
          <Download className="w-4 h-4" />
        </button>

        {onClose && (
          <button
            onClick={onClose}
            className="ml-1 px-2.5 py-1 text-xs text-slate-400 hover:text-white hover:bg-slate-800 rounded-md"
          >
            Minimize
          </button>
        )}
      </div>

      {confirmClear && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 bg-slate-950/95 border border-rose-500/40 rounded-xl shadow-2xl text-xs text-slate-200">
          <span>Clear whiteboard for everyone?</span>
          <button
            type="button"
            onClick={confirmClearBoard}
            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded-lg"
          >
            Clear All
          </button>
          <button
            type="button"
            onClick={() => setConfirmClear(false)}
            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Main Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`w-full h-full flex-1 touch-none ${
          activeTool === 'select' ? 'cursor-default' : 'cursor-crosshair'
        }`}
      />

      {/* Real-time remote peer cursors floating on canvas */}
      {Array.from(peerCursors.values()).map(cursor => (
        <div
          key={cursor.socketId}
          className="absolute pointer-events-none transition-all duration-75 z-10"
          style={{
            left: `${cursor.x}px`,
            top: `${cursor.y}px`,
            transform: 'translate(-2px, -2px)'
          }}
        >
          <svg className="w-4 h-4 drop-shadow-md" viewBox="0 0 24 24" fill={cursor.color}>
            <path d="M3 3l7 18 3-7 7-3L3 3z" />
          </svg>
          <span
            className="text-[10px] font-semibold px-1.5 py-0.5 rounded shadow text-white whitespace-nowrap ml-2"
            style={{ backgroundColor: cursor.color }}
          >
            {cursor.name}
          </span>
        </div>
      ))}

      {/* Text / Sticky Note Input Popover */}
      {textInputPos && (
        <div
          className="absolute z-30 p-2 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl"
          style={{ left: `${Math.min(textInputPos.x, (containerRef.current?.clientWidth || 500) - 220)}px`, top: `${textInputPos.y}px` }}
        >
          <textarea
            autoFocus
            rows={3}
            placeholder={activeTool === 'sticky' ? 'Write sticky note idea...' : 'Type text here...'}
            className="w-48 bg-slate-950 text-white text-sm p-2 rounded-lg border border-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                handleCommitText(e.currentTarget.value);
              } else if (e.key === 'Escape') {
                setTextInputPos(null);
              }
            }}
          />
          <div className="flex justify-end gap-1.5 mt-2">
            <button
              onClick={() => setTextInputPos(null)}
              className="px-2 py-1 text-xs text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              onClick={e => {
                const textarea = e.currentTarget.parentElement?.previousElementSibling as HTMLTextAreaElement;
                handleCommitText(textarea.value);
              }}
              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-md shadow"
            >
              Place
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
