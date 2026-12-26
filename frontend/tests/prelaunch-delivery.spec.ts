import {test, expect} from '@playwright/test';

test('prelaunch pack totals, delivery, suggestions and locked checkout', async ({page}) => {
  test.skip(process.env.NEXT_PUBLIC_PRELAUNCH_LOCK !== 'true');
  const products = ['Masoor Dal','Chana Dal','Sugar','Soybean','Moong Dal'].map((name,i)=>({
    name,id:String(i+1),sku:'TEST-'+i,price:125,pack_size:'1 kg',category_name:i===2?'Sugar':'Pulses',
    availability_status:i===4?'OUT_OF_STOCK':'AVAILABLE'
  }));
  await page.route('**/api/public/**', route=>{
    const path = new URL(route.request().url()).pathname.split('/').pop();
    const data:Record<string,unknown> = {
      products,stores:[{id:'test',name:'Birendranagar'}],
      'checkout-status':{enabled:true},
      'delivery-areas':[{municipality:'Birendranagar',ward_id:5,ward_number:5,delivery_fee:50,estimated_delivery_hours:3,minimum_order_value:100,free_delivery_threshold:500}]
    };
    return route.fulfill({json:data[path!] || []});
  });
  await page.goto('/product/masoor-dal');
  const buy=page.locator('.buy-box');
  await buy.getByRole('button',{name:/Pack of 3/}).click();
  await expect(buy.locator('.quantity span')).toHaveText('3');
  await buy.getByLabel('Delivery area and ward').selectOption('5');
  await expect(buy).toContainText('Estimated by');
  await expect(buy).toContainText('50 delivery');
  await buy.getByRole('button',{name:'Add to WhatsApp request'}).click();
  const drawer=page.getByRole('dialog',{name:/Cart/});
  await expect(drawer.getByRole('progressbar')).toHaveJSProperty('value',375);
  await expect(drawer.locator('.basket-extra')).toHaveCount(3);
  await drawer.getByRole('button',{name:'Add Sugar'}).click();
  await expect(drawer).toContainText('Free delivery threshold reached');
  await drawer.getByRole('link',{name:'Review request'}).click();
  await expect(page.locator('.cart-page').getByRole('progressbar')).toHaveJSProperty('value',500);
  await page.locator('.cart-line').first().getByLabel('Decrease quantity').click();
  await expect(page.locator('.cart-page .delivery-check')).toContainText('125 more for free delivery');
  await page.goto('/checkout');
  await expect(page).toHaveURL(/\/launch-info/);
});
