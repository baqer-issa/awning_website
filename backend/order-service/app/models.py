from typing import Annotated, Literal
import re

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


PositiveInt = Annotated[int, Field(strict=True, gt=0)]
Name = Annotated[str, StringConstraints(strict=True, min_length=1, max_length=100)]


class Item(StrictModel):
    product_id: PositiveInt
    quantity: Annotated[int, Field(strict=True, gt=0, le=999)]


class Cart(StrictModel):
    items: Annotated[list[Item], Field(min_length=1, max_length=100)]

    @field_validator("items")
    @classmethod
    def normalize_items(cls, items):
        quantities = {}
        for item in items:
            quantities[item.product_id] = quantities.get(item.product_id, 0) + item.quantity
        if any(quantity > 999 for quantity in quantities.values()):
            raise ValueError("Normalized quantity must not exceed 999 per product.")
        return [Item(product_id=pid, quantity=quantity) for pid, quantity in sorted(quantities.items())]


class Customer(StrictModel):
    first_name: Name
    last_name: Name
    email: Annotated[str, StringConstraints(strict=True, min_length=3, max_length=254)]
    phone: Annotated[str, StringConstraints(strict=True, min_length=7, max_length=30)]

    @field_validator("email")
    @classmethod
    def valid_email(cls, value):
        if not re.fullmatch(r"[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+", value):
            raise ValueError("Enter a valid email address.")
        return value


class Shipping(StrictModel):
    address: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=200)]
    apartment: Annotated[str, StringConstraints(strict=True, max_length=100)] = ""
    city: Name
    state: Name
    zip_code: Annotated[str, StringConstraints(strict=True, min_length=2, max_length=20)]
    country: Annotated[str, StringConstraints(strict=True, pattern=r"^[A-Z]{2}$")]


class Checkout(Cart):
    customer: Customer
    shipping: Shipping
    payment_method: Literal["DEMO_VISA", "DEMO_MASTERCARD", "DEMO_DISCOVER"]
