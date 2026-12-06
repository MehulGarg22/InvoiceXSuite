from typing import Annotated, Literal, TypeVar, Generic

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

Id = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{1,80}$")]
FieldKey = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z][a-zA-Z0-9]{0,40}$")]
Color = Annotated[str, StringConstraints(pattern=r"^#[a-fA-F0-9]{6}$")]
Short = Annotated[str, StringConstraints(max_length=300)]
Value = Annotated[str, StringConstraints(max_length=4000)]
Name = Annotated[str, StringConstraints(min_length=1, max_length=300)]
Hidden = Annotated[list[Annotated[str, StringConstraints(max_length=80)]], Field(max_length=40)]
Checksum = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]
Kind = Literal["summary", "experience", "education", "projects", "skills", "certifications",
               "awards", "publications", "achievements", "languages", "courses", "internships",
               "volunteering", "memberships", "interests", "references", "custom"]
TemplateId = Literal["classic", "modern", "minimalist", "software", "two-column", "compact-professional"]
Font = Literal["Inter", "Lato", "Source Sans 3", "Noto Sans", "Noto Serif", "Roboto"]
Align = Literal["left", "center", "right", "justify"]
Bullets = Literal["dot", "dash", "square", "none"]
Position = Literal["inline", "below", "right"]
DateFormat = Literal["short", "long", "numeric", "year"]
EntryLayout = Literal["stacked", "inline"]
DocumentMime = Literal["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]
Mime = Literal["application/pdf", "image/png", "image/jpeg", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False, allow_inf_nan=False)


class Typography(Model):
    family: Font
    size: float = Field(ge=5, le=48)
    weight: Literal[400, 700]
    italic: bool
    line: float = Field(ge=0.9, le=2)
    tracking: float = Field(ge=-1, le=3)
    align: Align
    caps: bool


class TypeStyles(Model):
    name: Typography
    headline: Typography
    heading: Typography
    title: Typography
    body: Typography
    secondary: Typography


class Colors(Model):
    name: Color
    headline: Color
    heading: Color
    body: Color
    secondary: Color
    link: Color
    divider: Color
    accent: Color
    background: Color


Margin = Annotated[float, Field(ge=0, le=110)]


class Margins(Model):
    top: Margin
    right: Margin
    bottom: Margin
    left: Margin


class Spacing(Model):
    header: float = Field(ge=0, le=40)
    section: float = Field(ge=0, le=36)
    heading: float = Field(ge=0, le=20)
    entry: float = Field(ge=0, le=24)
    paragraph: float = Field(ge=0, le=16)
    bullet: float = Field(ge=0, le=14)
    line: float = Field(ge=0, le=8)
    column: float = Field(ge=0, le=48)


class Header(Model):
    align: Literal["left", "center"]
    contact: Literal["single", "multiple", "grouped"]
    icons: bool
    photo: Literal["left", "right", "none"]


class Design(Model):
    size: Literal["A4", "LETTER"]
    unit: Literal["pt", "mm"]
    margins: Margins
    columns: Literal[1, 2]
    sidebar: Literal["left", "right"]
    ratio: float = Field(ge=0.22, le=0.48)
    pageNumbers: bool
    repeatingHeader: bool
    type: TypeStyles
    colors: Colors
    spacing: Spacing
    header: Header
    dateFormat: DateFormat
    divider: bool
    bullets: Bullets
    datePosition: Position
    entryLayout: EntryLayout


class SectionDesign(Model):
    align: Align | None = Field(None, exclude_if=lambda value: value is None)
    size: float | None = Field(None, ge=5, le=48, exclude_if=lambda value: value is None)
    weight: Literal[400, 700] | None = Field(None, exclude_if=lambda value: value is None)
    italic: bool | None = Field(None, exclude_if=lambda value: value is None)
    caps: bool | None = Field(None, exclude_if=lambda value: value is None)
    spacing: float | None = Field(None, ge=0, le=36, exclude_if=lambda value: value is None)
    divider: bool | None = Field(None, exclude_if=lambda value: value is None)
    bullets: Bullets | None = Field(None, exclude_if=lambda value: value is None)
    datePosition: Position | None = Field(None, exclude_if=lambda value: value is None)
    dateFormat: DateFormat | None = Field(None, exclude_if=lambda value: value is None)
    entryLayout: EntryLayout | None = Field(None, exclude_if=lambda value: value is None)


class Span(Model):
    text: Value
    bold: bool
    italic: bool
    underline: bool
    href: Short


class Paragraph(Model):
    id: Id
    kind: Literal["paragraph", "bullet"]
    spans: list[Span] = Field(max_length=20)


class Entry(Model):
    id: Id
    hidden: bool
    hiddenFields: Hidden
    fields: dict[FieldKey, Value]
    paragraphs: list[Paragraph] = Field(max_length=100)


class Section(Model):
    id: Id
    kind: Kind
    title: Short
    hidden: bool
    column: Literal["main", "sidebar"]
    breakBefore: bool
    mode: Literal["inline", "list", "grouped"]
    design: SectionDesign
    entries: list[Entry] = Field(max_length=75)


class PersonalLink(Model):
    id: Id
    label: Short
    url: Short
    hidden: bool


class Content(Model):
    personal: dict[FieldKey, Value]
    hiddenFields: Hidden
    photoId: Id | None
    links: list[PersonalLink] = Field(max_length=20)
    sections: list[Section] = Field(max_length=40)


class Snapshot(Model):
    schemaVersion: Literal[1]
    templateVersion: Literal[1]
    rendererVersion: Literal[1]
    content: Content
    design: Design
    template: TemplateId


class Draft(Model):
    name: Name
    masterId: Id | None
    archived: bool
    targetRole: Short
    targetCompany: Short
    jobDescription: Value
    notes: Value
    filename: Short
    snapshot: Snapshot


class Resume(Draft):
    id: Id
    createdAt: AwareDatetime
    updatedAt: AwareDatetime
    version: int = Field(ge=1)


class Update(Model):
    version: int = Field(ge=1)
    draft: Draft


class RevisionRequest(Model):
    id: Id
    name: Short
    notes: Value
    snapshot: Snapshot


class Revision(RevisionRequest):
    resumeId: Id
    createdAt: AwareDatetime


class FileInfo(Model):
    id: Id
    size: int = Field(gt=0, le=8 * 1024 * 1024)
    mime: Mime
    checksum: Checksum


class Asset(FileInfo):
    mime: Literal["image/png", "image/jpeg"]
    status: Literal["pending", "complete"]
    createdAt: AwareDatetime
    storageKey: Short | None = Field(None, exclude_if=lambda value: value is None)


class ExportRequest(FileInfo):
    mime: Literal["application/pdf"]
    revisionId: Id
    filename: Short
    label: Short
    pageCount: int = Field(gt=0, le=1000)
    templateVersion: Literal[1]
    rendererVersion: Literal[1]


class Export(Asset, ExportRequest):
    mime: Literal["application/pdf"]
    resumeId: Id


class OriginalRequest(FileInfo):
    mime: DocumentMime
    size: int = Field(gt=0, le=2 * 1024 * 1024)
    filename: Name


class Original(OriginalRequest):
    kind: Literal["original"] = "original"
    resumeId: Id
    status: Literal["pending", "complete"]
    createdAt: AwareDatetime
    storageKey: Short | None = Field(None, exclude_if=lambda value: value is None)


class SectionRule(Model):
    id: Id
    kind: Kind
    column: Literal["main", "sidebar"]
    breakBefore: bool
    design: SectionDesign


class PresetRequest(Model):
    name: Name
    template: TemplateId
    design: Design
    sectionRules: list[SectionRule] = Field(default_factory=list, max_length=40)


class Preset(PresetRequest):
    id: Id
    createdAt: AwareDatetime


class Settings(Model):
    theme: Literal["system", "light", "dark"] = "system"
    layout: Literal["grid", "list"] = "grid"


class Backup(Model):
    version: Literal[1]
    createdAt: AwareDatetime
    resumes: list[Resume] = Field(max_length=500)
    revisions: list[Revision] = Field(max_length=3000)
    exports: list[Export] = Field(max_length=3000)
    originals: list[Original] = Field(default_factory=list, max_length=3000)
    assets: list[Asset] = Field(max_length=1000)
    presets: list[Preset] = Field(max_length=500)
    settings: Settings


Record = TypeVar("Record")


class Page(Model, Generic[Record]):
    items: list[Record]
    cursor: str | None


class Upload(Model):
    url: str
    headers: dict[str, str]


class Pending(Model, Generic[Record]):
    record: Record
    upload: Upload | None


class Download(Model):
    url: str


def serialize(model: Model) -> dict:
    return model.model_dump(mode="json")
