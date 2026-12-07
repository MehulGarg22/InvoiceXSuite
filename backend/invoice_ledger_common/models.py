"""Versioned data contracts shared by the InvoiceLedger backend."""

from decimal import Decimal
from typing import Annotated, Generic, Literal, TypeVar

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator

Id = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{1,80}$")]
Short = Annotated[str, StringConstraints(max_length=300)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
Text = Annotated[str, StringConstraints(max_length=4000)]
Checksum = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]
Currency = Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]
Money = Annotated[Decimal, Field(ge=0, le=999_999_999_999, decimal_places=2)]
Version = Annotated[int, Field(strict=True, ge=1, le=2**53 - 1)]
AssetKind = Literal["logo", "signature", "stamp"]
ImageMime = Literal["image/png", "image/jpeg"]
OriginalMime = Literal["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"]
TemplateId = Literal["advocate-expense-bill", "classic-tax", "modern-saas", "minimalist", "compact-freelance", "detailed-ledger"]
CopySection = Literal["issuer", "recipient", "lineItems", "branding", "visibility", "notes", "terms"]
FileStatus = Literal["pending", "complete"]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Versioned(Model):
    schemaVersion: Literal[1] = 1


class ImageSize(Model):
    width: int = Field(ge=1, le=600)
    height: int = Field(ge=1, le=600)


class Branding(Model):
    logoAssetId: Id | None = None
    signatureAssetId: Id | None = None
    stampAssetId: Id | None = None
    logoSize: ImageSize | None = None
    signatureSize: ImageSize | None = None
    stampSize: ImageSize | None = None


class Party(Model):
    name: Short = ""
    email: Short = ""
    mobile: Short = ""
    address: Text = ""
    taxId: Short = ""


class Recipient(Party):
    clientName: Short = ""
    organization: Short = ""
    addressLines: list[Short] = Field(default_factory=list, max_length=10)
    referenceCode: Short = ""


class IssuerProfile(Party):
    businessName: Short = ""
    designation: Short = ""
    registrationNo: Short = ""
    officeAddress: Text = ""
    residenceAddress: Text = ""
    website: Short = ""
    bankDetails: Text = ""
    logoAssetId: Id | None = None
    signatureAssetId: Id | None = None
    stampAssetId: Id | None = None
    signOffText: Short = "Thank you."
    stampLines: list[Short] = Field(default_factory=list, max_length=8)


Issuer = IssuerProfile


class LineItem(Model):
    id: Id
    serialLabel: Short = ""
    partyName: Short = ""
    particular: Text = ""
    quantity: Decimal | None = Field(None, gt=0, le=1_000_000, decimal_places=4)
    unitPrice: Money | None = None
    taxRate: Decimal | None = Field(None, ge=0, le=100, decimal_places=4)
    discount: Money | None = None
    amount: Money | None = None
    customValues: dict[Id, Text] = Field(default_factory=dict, max_length=6, exclude_if=lambda value: not value)
    pageBreakBefore: bool = False


class DocumentMetadata(Model):
    documentType: Literal["invoice", "expense-bill"] = "expense-bill"
    documentKind: Literal["invoice", "expense-bill"] = "expense-bill"
    number: Short = ""
    invoiceNumber: Short = ""
    issueDate: Annotated[str, StringConstraints(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")] | None = None
    dueDate: Annotated[str, StringConstraints(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")] | None = None
    reference: Short = ""
    currency: Currency = "INR"
    status: Literal["draft", "issued", "paid", "void"] = "draft"
    coverNote: Text = ""
    sectionHeading: Short = "Expenses"
    notes: Text = ""
    terms: Text = ""
    amountInWords: Short = ""

    @model_validator(mode="before")
    @classmethod
    def document_aliases(cls, data):
        if isinstance(data, dict):
            data = data.copy()
            for canonical, prior in (("documentKind", "documentType"), ("invoiceNumber", "number")):
                if canonical in data or prior in data:
                    value = data.get(canonical, data.get(prior))
                    data.update({canonical: value, prior: value})
        return data

    @model_validator(mode="after")
    def validate_dates(self):
        from datetime import date

        for value in (self.issueDate, self.dueDate):
            if value is not None:
                date.fromisoformat(value)
        if self.issueDate and self.dueDate and self.dueDate < self.issueDate:
            raise ValueError("Due date must be on or after the issue date.")
        return self


class Columns(Model):
    serialNumber: bool = True
    partyName: bool = True
    particular: bool = True
    quantity: bool = True
    unitPrice: bool = True
    taxRate: bool = True
    amount: bool = True


class Fields(Model):
    issuerContact: bool = True
    issuerAddress: bool = True
    recipientContact: bool = True
    taxIds: bool = True
    dueDate: bool = True
    amountInWords: bool = True
    notes: bool = True
    terms: bool = True
    logo: bool = True
    signature: bool = True
    stamp: bool = True


Placement = Literal["auto", "left", "center", "right"]


class Margins(Model):
    top: int = Field(default=33, ge=16, le=80)
    right: int = Field(default=36, ge=16, le=80)
    bottom: int = Field(default=31, ge=16, le=80)
    left: int = Field(default=36, ge=16, le=80)


class Design(Model):
    pageSize: Literal["A4", "LETTER"] = "A4"
    font: Literal["Inter", "Lato", "Source Sans 3", "Noto Sans", "Noto Serif", "Roboto"] = "Noto Serif"
    accent: Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")] = "#18344c"
    ink: Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")] = "#191919"
    margins: Margins = Field(default_factory=Margins)
    fontScale: int = Field(default=100, ge=85, le=120)
    rowPadding: int = Field(default=5, ge=3, le=12)
    sectionGap: int = Field(default=10, ge=4, le=24)
    logoPlacement: Placement = "auto"
    signaturePlacement: Placement = "auto"
    stampPlacement: Placement = "auto"
    pageNumbers: bool = True
    repeatTableHeader: bool = True
    numbering: Literal["indian", "international"] = "indian"


class CustomColumn(Model):
    id: Id
    label: Name
    visible: bool = True


class InvoiceSnapshot(Versioned, Branding):
    template: TemplateId = "advocate-expense-bill"
    templateVersion: Literal[1] = 1
    rendererVersion: Literal[1] = 1
    issuer: Issuer = Field(default_factory=Issuer)
    recipient: Recipient = Field(default_factory=Recipient)
    metadata: DocumentMetadata = Field(default_factory=DocumentMetadata)
    lineItems: list[LineItem] = Field(default_factory=list, max_length=250)
    customColumns: list[CustomColumn] = Field(default_factory=list, max_length=6, exclude_if=lambda value: not value)
    design: Design = Field(default_factory=Design)
    columns: Columns = Field(default_factory=Columns)
    fields: Fields = Field(default_factory=Fields)
    total: Money | None = None
    amountInWords: Short = ""
    notes: Text = ""
    terms: Text = ""

    @model_validator(mode="after")
    def unique_line_ids(self):
        if len({item.id for item in self.lineItems}) != len(self.lineItems):
            raise ValueError("Line item IDs must be unique.")
        if len({column.id for column in self.customColumns}) != len(self.customColumns):
            raise ValueError("Column IDs must be unique.")
        for field in ("logoAssetId", "signatureAssetId", "stampAssetId"):
            outer, inner = getattr(self, field), getattr(self.issuer, field)
            if outer is not None and inner is not None and outer != inner:
                raise ValueError(f"Conflicting branding references for {field}.")
            value = outer or inner
            setattr(self, field, value)
            setattr(self.issuer, field, value)
        return self


class Draft(Versioned):
    name: Name
    archived: bool = False
    snapshot: InvoiceSnapshot


class Invoice(Draft):
    id: Id
    createdAt: AwareDatetime
    updatedAt: AwareDatetime
    version: Version


class Update(Model):
    version: Version
    draft: Draft


class RevisionRequest(Versioned):
    id: Id
    name: Name
    notes: Text = ""
    snapshot: InvoiceSnapshot


class Revision(RevisionRequest):
    invoiceId: Id
    createdAt: AwareDatetime


class FileInfo(Versioned):
    id: Id
    size: int = Field(strict=True, gt=0, le=8 * 1024 * 1024)
    checksum: Checksum


class FileState(Model):
    status: FileStatus
    createdAt: AwareDatetime
    storageKey: Short


class AssetRequest(FileInfo):
    mime: ImageMime
    size: int = Field(strict=True, gt=0, le=2 * 1024 * 1024)
    kind: AssetKind | None = None
    name: Short = ""


class Asset(AssetRequest, FileState):
    archived: bool = False


class Export(FileInfo, FileState):
    invoiceId: Id
    revisionId: Id
    filename: Name
    mime: Literal["application/pdf"]
    pageCount: int = Field(ge=1, le=1000)
    label: Short = ""
    templateVersion: Literal[1] = 1
    rendererVersion: Literal[1] = 1


class Original(FileInfo, FileState):
    invoiceId: Id
    kind: Literal["original"] = "original"
    filename: Name
    mime: OriginalMime
    size: int = Field(strict=True, gt=0, le=2 * 1024 * 1024)


class PresetRequest(Versioned, Branding):
    name: Name
    template: TemplateId = "advocate-expense-bill"
    design: Design = Field(default_factory=Design)
    issuer: IssuerProfile | None = None
    columns: Columns = Field(default_factory=Columns)
    fields: Fields = Field(default_factory=Fields)

    @model_validator(mode="after")
    def branding_aliases(self):
        if self.issuer:
            for field in ("logoAssetId", "signatureAssetId", "stampAssetId"):
                outer, inner = getattr(self, field), getattr(self.issuer, field)
                if outer and inner and outer != inner:
                    raise ValueError(f"Conflicting branding references for {field}.")
                setattr(self, field, outer or inner)
                setattr(self.issuer, field, outer or inner)
        return self


class Preset(PresetRequest):
    id: Id
    createdAt: AwareDatetime


class Settings(Versioned):
    theme: Literal["system", "light", "dark"] = "system"
    layout: Literal["grid", "list"] = "grid"
    defaultCurrency: Currency = "INR"
    version: int = Field(default=0, strict=True, ge=0, le=2**53 - 1)


class Backup(Versioned):
    createdAt: AwareDatetime
    invoices: list[Invoice] = Field(max_length=500)
    revisions: list[Revision] = Field(default_factory=list, max_length=3000)
    exports: list[Export] = Field(default_factory=list, max_length=3000)
    originals: list[Original] = Field(default_factory=list, max_length=3000)
    assets: list[Asset] = Field(default_factory=list, max_length=1000)
    presets: list[Preset] = Field(default_factory=list, max_length=500)
    settings: Settings = Field(default_factory=Settings)


Record = TypeVar("Record")


class Page(Model, Generic[Record]):
    items: list[Record] = Field(max_length=100)
    cursor: Annotated[str, StringConstraints(max_length=260)] | None = None


def serialize(model: Model) -> dict:
    return model.model_dump(mode="json")
