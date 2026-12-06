import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, test } from 'vitest'
import { Pagination } from '../ui/Pagination'
import { lastPage, pageList, usePaged } from './paging'

describe('pageList', () => {
  test('all_pages_when_few', () => {
    expect(pageList(1, 5)).toEqual([1, 2, 3, 4, 5])
  })
  test('first_window_then_gap_then_last', () => {
    expect(pageList(1, 19)).toEqual([1, 2, 3, 'gap', 19])
  })
  test('window_around_current_with_both_gaps', () => {
    expect(pageList(10, 19)).toEqual([1, 'gap', 9, 10, 11, 'gap', 19])
  })
  test('single_missing_page_is_shown_not_gapped', () => {
    expect(pageList(4, 19)).toEqual([1, 2, 3, 4, 5, 'gap', 19])
    expect(pageList(19, 19)).toEqual([1, 'gap', 17, 18, 19])
  })
  test('compact_keeps_at_most_five_buttons', () => {
    expect(pageList(1, 38, true)).toEqual([1, 2, 3, 'gap', 38])
    expect(pageList(10, 38, true)).toEqual([1, 'gap', 10, 'gap', 38])
    expect(pageList(38, 38, true)).toEqual([1, 'gap', 36, 37, 38])
    expect(pageList(2, 5, true)).toEqual([1, 2, 3, 4, 5])
  })
  test('last_page_rounds_up_and_is_at_least_one', () => {
    expect(lastPage(377)).toBe(38)
    expect(lastPage(0)).toBe(1)
  })
})

describe('Pagination', () => {
  test('hidden_when_everything_fits', () => {
    const { container } = render(<Pagination page={1} total={10} onPage={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  test('moves_between_pages_without_summary_text', async () => {
    function Harness() {
      const [page, setPage] = useState(1)
      return <Pagination page={page} total={377} onPage={setPage} />
    }
    render(<Harness />)
    expect(screen.queryByText(/de 377/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Página 1' })).toHaveAttribute('aria-current', 'page')
    await userEvent.click(screen.getByRole('button', { name: 'Página 38' }))
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Página anterior' }))
    expect(screen.getByRole('button', { name: 'Página 37' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('usePaged', () => {
  function List({ items, filter }: { items: number[]; filter: string }) {
    const p = usePaged(items, filter)
    return (
      <>
        <ul>{p.slice.map((n) => <li key={n}>{n}</li>)}</ul>
        <Pagination page={p.page} total={p.total} onPage={p.setPage} />
      </>
    )
  }

  test('slices_and_goes_back_to_page_one_when_the_filter_changes', async () => {
    const items = Array.from({ length: 25 }, (_, i) => i + 1)
    const { rerender } = render(<List items={items} filter="a" />)
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    await userEvent.click(screen.getByRole('button', { name: 'Página 3' }))
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['21', '22', '23', '24', '25'])
    rerender(<List items={items} filter="b" />)
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('1')
  })

  test('clamps_to_the_last_page_when_the_list_shrinks', async () => {
    const items = Array.from({ length: 25 }, (_, i) => i + 1)
    const { rerender } = render(<List items={items} filter="a" />)
    await userEvent.click(screen.getByRole('button', { name: 'Página 3' }))
    rerender(<List items={items.slice(0, 12)} filter="a" />)
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['11', '12'])
  })
})
