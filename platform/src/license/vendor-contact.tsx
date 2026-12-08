import { vendor } from '@/license/vendor';

// The vendor's phone, Facebook and email as links, so a locked hospital can call or message straight from the screen.
export function VendorContact() {
  return (
    <p className="license-contact">
      ติดต่อผู้พัฒนา {vendor.name} เพื่อขอ token key<br />
      โทร <a href={`tel:${vendor.phone.replaceAll('-', '')}`}>{vendor.phone}</a>
      {' · '}Facebook <a href={`https://www.facebook.com/${vendor.facebook}`} target="_blank" rel="noreferrer">{vendor.facebook}</a>
      <br />อีเมล <a href={`mailto:${vendor.email}`}>{vendor.email}</a>
    </p>
  );
}
