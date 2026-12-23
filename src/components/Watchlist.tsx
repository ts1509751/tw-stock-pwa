import { useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { Quote, WatchlistItem } from '../types/stock';
import {
  formatCompactVolume,
  formatPrice,
  formatSignedChange,
  formatSignedPct,
  getTrendClass,
} from '../utils/format';

interface WatchlistProps {
  items: WatchlistItem[];
  quotesMap: Record<string, Quote>;
  selectedId: string | null;
  loading: boolean;
  onSelect: (item: WatchlistItem) => void;
  onRemove: (id: string) => void;
  onReorder: (activeId: string, overId: string) => void;
  onOpenSearch: () => void;
}

interface SortableRowProps {
  item: WatchlistItem;
  quote?: Quote;
  isSelected: boolean;
  isEditing: boolean;
  loading: boolean;
  onSelect: () => void;
  onRemove: () => void;
}

function SortableStockRow({
  item,
  quote,
  isSelected,
  isEditing,
  loading,
  onSelect,
  onRemove,
}: SortableRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const trend = getTrendClass(quote?.change);
  const pillClass = quote?.isLimitUp
    ? 'pill-limit-up'
    : quote?.isLimitDown
    ? 'pill-limit-down'
    : `pill-${trend}`;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`stock-row ${isSelected ? 'selected' : ''} ${
        isEditing ? 'editing' : ''
      } ${isDragging ? 'dragging' : ''}`}
      data-stock-id={item.id}
    >
      <button
        type="button"
        className="drag-handle"
        aria-label={`拖曳排序 ${item.name}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} />
      </button>

      <button type="button" className="stock-row-main" onClick={onSelect}>
        <div className="stock-name-line">
          <span className="stock-name">{quote?.name || item.name}</span>
          <span className={`market-badge ${item.market}`}>
            {item.market === 'otc' ? '上櫃' : '上市'}
          </span>
        </div>
        <div className="stock-sub-line">
          <span className="mono">{item.code}</span>
          {quote?.isLimitUp && <span className="trend-up">漲停</span>}
          {quote?.isLimitDown && <span className="trend-down">跌停</span>}
        </div>
      </button>

      <div className="price-col" onClick={onSelect} role="button" tabIndex={-1}>
        {quote && quote.price !== null ? (
          <>
            <span className={`price-value mono trend-${trend}`}>
              {formatPrice(quote.price)}
            </span>
            <span className="volume-sub mono">
              量 {formatCompactVolume(quote.volume)}
            </span>
          </>
        ) : loading ? (
          <>
            <span className="skeleton" style={{ width: 62, height: 18 }} />
            <span className="skeleton" style={{ width: 46, height: 12, marginTop: 4 }} />
          </>
        ) : (
          <>
            <span className="price-value mono trend-flat">--</span>
            <span className="volume-sub mono">量 --</span>
          </>
        )}
      </div>

      <div className="change-col" onClick={onSelect} role="button" tabIndex={-1}>
        {quote && quote.price !== null ? (
          <>
            <span className={`change-pill mono ${pillClass}`}>
              {formatSignedPct(quote.changePct)}
            </span>
            <span className={`change-abs mono trend-${trend}`}>
              {formatSignedChange(quote.change)}
            </span>
          </>
        ) : loading ? (
          <span className="skeleton" style={{ width: 72, height: 26 }} />
        ) : (
          <span className="change-pill mono pill-flat">--%</span>
        )}
      </div>

      {isEditing && (
        <button
          type="button"
          className="delete-btn"
          aria-label={`刪除 ${item.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <Trash2 size={15} />
        </button>
      )}
    </div>
  );
}

export function Watchlist({
  items,
  quotesMap,
  selectedId,
  loading,
  onSelect,
  onRemove,
  onReorder,
  onOpenSearch,
}: WatchlistProps) {
  const [isEditing, setIsEditing] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 120, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorder(String(active.id), String(over.id));
    }
  };

  return (
    <section className="watchlist-pane" aria-label="自選股看盤清單">
      <div className="watchlist-toolbar">
        <button
          type="button"
          id="open-search-bar"
          className="search-trigger"
          onClick={onOpenSearch}
        >
          <Search size={16} color="#64748b" />
          <span>搜尋代號或股名加入自選...</span>
        </button>

        <button
          type="button"
          id="toggle-edit-watchlist"
          className={`icon-btn ${isEditing ? 'active' : ''}`}
          onClick={() => setIsEditing((v) => !v)}
          aria-pressed={isEditing}
          title="編輯自選清單"
        >
          <SlidersHorizontal size={15} />
          <span>{isEditing ? '完成' : '管理'}</span>
        </button>
      </div>

      <div className={`list-header ${isEditing ? 'editing' : ''}`}>
        <span />
        <span>標的</span>
        <span className="align-right">現價 / 量(張)</span>
        <span className="align-right">漲跌幅</span>
        {isEditing && <span />}
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <div>尚未加入任何自選股</div>
          <p>支援搜尋所有上市（TWSE）與上櫃（TPEx）股票及 ETF</p>
          <button
            type="button"
            className="icon-btn primary"
            onClick={onOpenSearch}
            style={{ margin: '0 auto', padding: '0 16px' }}
          >
            <Plus size={15} /> 加入自選股
          </button>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={items.map((i) => i.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="watchlist-rows">
              {items.map((item) => (
                <SortableStockRow
                  key={item.id}
                  item={item}
                  quote={quotesMap[item.id]}
                  isSelected={selectedId === item.id}
                  isEditing={isEditing}
                  loading={loading}
                  onSelect={() => onSelect(item)}
                  onRemove={() => onRemove(item.id)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <div className="watchlist-footer">
        <span>提示：按住左側 ⋮⋮ 握把可拖曳排序，點「管理」可刪除自選；清單自動儲存在本機瀏覽器。</span>
        <span>資料來源：臺灣證券交易所（TWSE）及證券櫃檯買賣中心（TPEx）公開資訊。</span>
      </div>
    </section>
  );
}
