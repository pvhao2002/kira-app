import {render} from '@testing-library/react';
import {PriceBox} from './PriceBox';

const none = {priceVnd: null, priceCheckedAt: null, priceBand: null};

describe('PriceBox', () => {
  it('freshPriceWithVnTime', () => {
    const {container} = render(<PriceBox price={{...none, priceVnd: 459000, priceCheckedAt: '2026-12-18T02:05:00Z'}}/>);
    expect(container.textContent).toBe('459.000đ · cập nhật 09:05 18/12');
  });

  it('bandLabelWhenNoFreshPrice', () => {
    const {container} = render(<PriceBox price={{...none,
      priceBand: {minVnd: 350000, maxVnd: 420000, verifiedAt: '2026-12-17T18:30:00Z'}}}/>);
    expect(container.textContent).toBe('Tầm giá 350.000–420.000đ · kiểm 18/12');
  });

  it('viewPriceWhenNeither', () => {
    const {container} = render(<PriceBox price={none}/>);
    expect(container.textContent).toBe('Xem giá trên Shopee');
  });
});
