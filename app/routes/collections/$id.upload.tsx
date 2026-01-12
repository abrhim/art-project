import { useState, useRef } from "react";
import { Form, Link, redirect } from "react-router";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Badge } from "~/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$id.upload";

// Color palette schema for artwork metadata
const colorPaletteSchema = z.object({
  temperature: z.enum(["warm", "cool", "neutral", "mixed"]).nullable(),
  saturation: z.enum(["vibrant", "muted", "monochromatic"]).nullable(),
  brightness: z.enum(["light", "dark", "high-contrast"]).nullable(),
  dominantColors: z.array(z.string()).default([]),
}).nullable();

// Metadata schema for artwork analysis
const metadataSchema = z.object({
  artMovement: z.array(z.string()).default([]),
  timePeriod: z.string().nullable(),
  genre: z.string().nullable(),
  subjectTags: z.array(z.string()).default([]),
  colorPalette: colorPaletteSchema,
  complexity: z.enum(["simple", "moderate", "complex"]).nullable(),
  representationalLevel: z.enum(["photorealistic", "realistic", "stylized", "semi-abstract", "abstract"]).nullable(),
  mood: z.array(z.string()).default([]),
  medium: z.string().nullable(),
  brushwork: z.enum(["smooth", "visible", "impasto", "flat", "gestural", "mixed"]).nullable(),
}).nullable();

const artworkSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  artistName: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  imageData: z.string().min(1, "Image is required"),
  imageMimeType: z.string().min(1),
  sourceUrl: z.string().url().optional().or(z.literal("")),
  yearCreated: z.number().int().min(1).max(2100).optional(),
  metadata: metadataSchema.optional(),
});

export function meta() {
  return [{ title: "Upload Artwork - museo." }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const { data: collection, error } = await supabase
    .from("collections")
    .select(`
      *,
      collection_invites(user_id)
    `)
    .eq("id", params.id)
    .single();

  if (error || !collection) {
    throw new Response("Collection not found", { status: 404 });
  }

  // Check access
  const isOwner = collection.creator_id === user.id;
  const isInvited = collection.collection_invites?.some(
    (i: any) => i.user_id === user.id
  );

  if (!isOwner && !isInvited) {
    throw new Response("Access denied", { status: 403 });
  }

  if (!collection.is_open_for_submissions) {
    throw redirect(`/collections/${params.id}`);
  }

  return { collection };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  // Verify access
  const { data: collection } = await supabase
    .from("collections")
    .select(`*, collection_invites(user_id)`)
    .eq("id", params.id)
    .single();

  if (!collection) {
    return { error: "Collection not found" };
  }

  const isOwner = collection.creator_id === user.id;
  const isInvited = collection.collection_invites?.some(
    (i: any) => i.user_id === user.id
  );

  if (!isOwner && !isInvited) {
    return { error: "Access denied" };
  }

  if (!collection.is_open_for_submissions) {
    return { error: "Submissions are closed" };
  }

  const formData = await request.formData();
  const title = formData.get("title") as string;
  const artistName = formData.get("artistName") as string;
  const description = formData.get("description") as string;
  const imageData = formData.get("imageData") as string;
  const imageMimeType = formData.get("imageMimeType") as string;
  const sourceUrl = formData.get("sourceUrl") as string;
  const yearCreatedStr = formData.get("yearCreated") as string;
  const metadataStr = formData.get("metadata") as string;

  // Parse yearCreated if present
  const yearCreated = yearCreatedStr ? parseInt(yearCreatedStr, 10) : undefined;

  // Parse metadata if present
  let metadata;
  if (metadataStr) {
    try {
      metadata = JSON.parse(metadataStr);
    } catch {
      // Ignore invalid JSON
    }
  }

  const result = artworkSchema.safeParse({
    title,
    artistName: artistName || undefined,
    description: description || undefined,
    imageData,
    imageMimeType,
    sourceUrl: sourceUrl || undefined,
    yearCreated: yearCreated && !isNaN(yearCreated) ? yearCreated : undefined,
    metadata,
  });

  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  // Build the insert object
  const insertData: Record<string, unknown> = {
    collection_id: params.id!,
    contributor_id: user.id,
    title,
    artist_name: artistName || null,
    description: description || null,
    image_data: imageData,
    image_mime_type: imageMimeType,
    source_url: sourceUrl || null,
  };

  // Add metadata fields if available
  if (metadata) {
    insertData.art_movement = metadata.artMovement || null;
    insertData.time_period = metadata.timePeriod || null;
    insertData.genre = metadata.genre || null;
    insertData.subject_tags = metadata.subjectTags || null;
    insertData.color_palette = metadata.colorPalette || null;
    insertData.complexity = metadata.complexity || null;
    insertData.representational_level = metadata.representationalLevel || null;
    insertData.mood = metadata.mood || null;
    insertData.medium = metadata.medium || null;
    insertData.brushwork = metadata.brushwork || null;
    insertData.metadata_analyzed = true;
  }

  if (yearCreated && !isNaN(yearCreated)) {
    insertData.year_created = yearCreated;
  }

  const { error } = await supabase.from("artworks").insert(insertData);

  if (error) {
    console.error("Insert error:", error);
    return { error: "Failed to save artwork. Please try again." };
  }

  return { success: true };
}

export default function UploadArtwork({ loaderData, actionData }: Route.ComponentProps) {
  const { collection } = loaderData;
  const [imageData, setImageData] = useState<string>("");
  const [imageMimeType, setImageMimeType] = useState<string>("");
  const [imageError, setImageError] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // AI analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [title, setTitle] = useState("");
  const [artistName, setArtistName] = useState("");
  const [description, setDescription] = useState("");
  const [yearCreated, setYearCreated] = useState<number | null>(null);
  const [metadata, setMetadata] = useState<z.infer<typeof metadataSchema>>(null);

  const validTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const heicTypes = ["image/heic", "image/heif"];
  const maxSize = 10 * 1024 * 1024; // 10MB for HEIC (they're larger), will be smaller after conversion

  const isHeicFile = (file: File): boolean => {
    // Check MIME type
    if (heicTypes.includes(file.type.toLowerCase())) return true;
    // Check file extension (some browsers don't report correct MIME for HEIC)
    const ext = file.name.toLowerCase().split('.').pop();
    return ext === 'heic' || ext === 'heif';
  };

  const processFile = async (file: File) => {
    setImageError("");
    setIsProcessing(true);

    const isHeic = isHeicFile(file);

    if (!validTypes.includes(file.type) && !isHeic) {
      setImageError("Please upload a JPEG, PNG, WebP, GIF, or HEIC image");
      setIsProcessing(false);
      return;
    }

    if (file.size > maxSize) {
      setImageError("Image must be under 10MB. Try compressing it first");
      setIsProcessing(false);
      return;
    }

    try {
      let processedBlob: Blob = file;
      let mimeType = file.type;

      // Convert HEIC to JPEG using dynamic import to avoid SSR issues
      if (isHeic) {
        setImageError(""); // Clear any previous error
        const heic2any = (await import("heic2any")).default;
        const convertedBlob = await heic2any({
          blob: file,
          toType: "image/jpeg",
          quality: 0.9,
        });
        // heic2any can return array for multi-image HEIC, we take first
        processedBlob = Array.isArray(convertedBlob) ? convertedBlob[0] : convertedBlob;
        mimeType = "image/jpeg";
      }

      // Check converted size (HEIC converts to larger JPEG sometimes)
      if (processedBlob.size > 5 * 1024 * 1024) {
        setImageError("Converted image is too large (over 5MB). Try a smaller image");
        setIsProcessing(false);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        setImageData(reader.result as string);
        setImageMimeType(mimeType);
        setIsProcessing(false);
      };
      reader.onerror = () => {
        setImageError("Failed to read the image file");
        setIsProcessing(false);
      };
      reader.readAsDataURL(processedBlob);
    } catch (err) {
      console.error("Image processing error:", err);
      setImageError("Failed to process image. If this is a HEIC file, try converting it to JPEG first");
      setIsProcessing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleUrlSubmit = async () => {
    if (!urlInput.trim()) return;

    setImageError("");
    setIsProcessing(true);

    try {
      const response = await fetch(urlInput);
      if (!response.ok) {
        throw new Error("Could not fetch image");
      }

      const contentType = response.headers.get("content-type") || "";
      let mimeType = contentType.split(";")[0];

      // Check if it's a HEIC file (by content-type or URL extension)
      const urlLower = urlInput.toLowerCase();
      const isHeicUrl = heicTypes.includes(mimeType) || urlLower.endsWith('.heic') || urlLower.endsWith('.heif');

      if (!validTypes.includes(mimeType) && !isHeicUrl) {
        setImageError("URL does not point to a valid image (JPEG, PNG, WebP, GIF, or HEIC)");
        setIsProcessing(false);
        return;
      }

      let blob = await response.blob();
      if (blob.size > maxSize) {
        setImageError("Image from URL is too large (must be under 10MB)");
        setIsProcessing(false);
        return;
      }

      // Convert HEIC to JPEG
      if (isHeicUrl) {
        const heic2any = (await import("heic2any")).default;
        const convertedBlob = await heic2any({
          blob,
          toType: "image/jpeg",
          quality: 0.9,
        });
        blob = Array.isArray(convertedBlob) ? convertedBlob[0] : convertedBlob;
        mimeType = "image/jpeg";
      }

      // Check converted size
      if (blob.size > 5 * 1024 * 1024) {
        setImageError("Converted image is too large (over 5MB). Try a smaller image");
        setIsProcessing(false);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        setImageData(reader.result as string);
        setImageMimeType(mimeType);
        setIsProcessing(false);
      };
      reader.onerror = () => {
        setImageError("Failed to process the image");
        setIsProcessing(false);
      };
      reader.readAsDataURL(blob);
    } catch (err) {
      console.error("URL fetch error:", err);
      // Check for CORS or network errors
      if (err instanceof TypeError && err.message.includes("fetch")) {
        setImageError("Cannot fetch this image due to cross-origin restrictions. Try downloading the image and uploading it directly instead.");
      } else {
        setImageError("Could not fetch or process the image. Please check the URL or try uploading the file directly.");
      }
      setIsProcessing(false);
    }
  };

  const clearImage = () => {
    setImageData("");
    setImageMimeType("");
    setImageError("");
    setUrlInput("");
    setTitle("");
    setArtistName("");
    setDescription("");
    setYearCreated(null);
    setMetadata(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const analyzeWithAI = async () => {
    if (!imageData) return;

    setIsAnalyzing(true);
    try {
      const response = await fetch("/api/analyze-artwork", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageData }),
      });

      const result = await response.json();

      if (result.error) {
        setImageError(result.error);
      } else {
        // Set identification fields if available
        if (result.title) setTitle(result.title);
        if (result.artistName) setArtistName(result.artistName);
        if (result.description) setDescription(result.description);
        if (result.yearCreated) setYearCreated(result.yearCreated);

        // Set metadata if available
        if (result.metadata) {
          setMetadata(result.metadata);
        }

        // Show a helpful message if artwork wasn't identified but metadata was extracted
        if (!result.identified && result.metadata) {
          setImageError("Artwork not recognized. Please enter title and artist manually. Visual analysis has been captured.");
        }
      }
    } catch {
      setImageError("Failed to analyze image");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to={`/collections/${collection.id}`} viewTransition>Back to Collection</Link>
        </Button>
      }
    >
      <main className="max-w-2xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
            Add Artwork
          </h1>
          <p className="text-muted-foreground">
            Contribute to "{collection.title || "this collection"}"
          </p>
        </div>

        {actionData?.success ? (
          <Card>
            <CardContent className="py-12 text-center">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="font-serif text-xl font-semibold mb-2">Artwork Added!</h3>
              <p className="text-muted-foreground mb-6">
                Your artwork has been added to the collection.
              </p>
              <div className="flex gap-3 justify-center">
                <Button variant="outline" asChild>
                  <Link to={`/collections/${collection.id}`} viewTransition>View Collection</Link>
                </Button>
                <Button onClick={() => window.location.reload()}>
                  Add Another
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Form method="post" className="space-y-8">
            {actionData?.error && (
              <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
                {actionData.error}
              </div>
            )}

            <input type="hidden" name="imageData" value={imageData} />
            <input type="hidden" name="imageMimeType" value={imageMimeType} />
            {yearCreated && <input type="hidden" name="yearCreated" value={yearCreated} />}
            {metadata && <input type="hidden" name="metadata" value={JSON.stringify(metadata)} />}

            {/* Image Upload */}
            <Card>
              <CardHeader>
                <CardTitle className="font-serif">Image</CardTitle>
                <CardDescription>
                  Upload an image file or paste a direct image URL
                </CardDescription>
              </CardHeader>
              <CardContent>
                {imageData ? (
                  <div className="space-y-4">
                    <div className="relative aspect-video bg-muted rounded overflow-hidden">
                      <img
                        src={imageData}
                        alt="Preview"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex justify-between items-center">
                      <Badge variant="secondary">{imageMimeType}</Badge>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={analyzeWithAI}
                          disabled={isAnalyzing}
                        >
                          {isAnalyzing ? "Analyzing..." : "Analyze with AI"}
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={clearImage}>
                          Remove
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <Tabs defaultValue="upload" className="w-full">
                    <TabsList className="w-full">
                      <TabsTrigger value="upload" className="flex-1">Upload File</TabsTrigger>
                      <TabsTrigger value="url" className="flex-1">From URL</TabsTrigger>
                    </TabsList>

                    <TabsContent value="upload" className="mt-4">
                      <div
                        className="border-2 border-dashed border-border rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                        <div className="text-muted-foreground">
                          <svg className="w-12 h-12 mx-auto mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                          <p className="mb-1">
                            {isProcessing ? "Processing..." : "Drop an image here or click to browse"}
                          </p>
                          <p className="text-sm">JPEG, PNG, WebP, GIF, or HEIC up to 10MB</p>
                        </div>
                      </div>
                    </TabsContent>

                    <TabsContent value="url" className="mt-4 space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="imageUrl">Image URL</Label>
                        <Input
                          id="imageUrl"
                          type="url"
                          placeholder="https://example.com/image.jpg"
                          value={urlInput}
                          onChange={(e) => setUrlInput(e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">
                          Must be a direct link to an image file
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleUrlSubmit}
                        disabled={!urlInput.trim() || isProcessing}
                        className="w-full"
                      >
                        {isProcessing ? "Fetching..." : "Fetch Image"}
                      </Button>
                    </TabsContent>
                  </Tabs>
                )}

                {imageError && (
                  <p className="text-sm text-destructive mt-4">{imageError}</p>
                )}
              </CardContent>
            </Card>

            {/* Artwork Details */}
            <Card>
              <CardHeader>
                <CardTitle className="font-serif">Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="title">Title *</Label>
                  <Input
                    id="title"
                    name="title"
                    required
                    placeholder="Name of the artwork"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="artistName">Artist Name</Label>
                  <Input
                    id="artistName"
                    name="artistName"
                    placeholder="Who created this piece?"
                    value={artistName}
                    onChange={(e) => setArtistName(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    name="description"
                    rows={3}
                    placeholder="Any context or notes about this piece..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                {urlInput && (
                  <input type="hidden" name="sourceUrl" value={urlInput} />
                )}
              </CardContent>
            </Card>

            {/* Metadata Section - shown after AI analysis */}
            {metadata && (
              <Card>
                <CardHeader>
                  <CardTitle className="font-serif">Visual Analysis</CardTitle>
                  <CardDescription>
                    AI-extracted metadata for preference analysis. You can edit these if needed.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Style & Era */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="genre">Genre</Label>
                      <Select
                        value={metadata.genre || ""}
                        onValueChange={(value) => setMetadata(prev => prev ? { ...prev, genre: value } : null)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select genre" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="History Painting">History Painting</SelectItem>
                          <SelectItem value="Portrait">Portrait</SelectItem>
                          <SelectItem value="Genre Scene">Genre Scene</SelectItem>
                          <SelectItem value="Landscape">Landscape</SelectItem>
                          <SelectItem value="Seascape">Seascape</SelectItem>
                          <SelectItem value="Cityscape">Cityscape</SelectItem>
                          <SelectItem value="Still Life">Still Life</SelectItem>
                          <SelectItem value="Animal">Animal</SelectItem>
                          <SelectItem value="Abstract">Abstract</SelectItem>
                          <SelectItem value="Religious">Religious</SelectItem>
                          <SelectItem value="Mythological">Mythological</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="timePeriod">Time Period</Label>
                      <Select
                        value={metadata.timePeriod || ""}
                        onValueChange={(value) => setMetadata(prev => prev ? { ...prev, timePeriod: value } : null)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select time period" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Ancient">Ancient</SelectItem>
                          <SelectItem value="Medieval">Medieval</SelectItem>
                          <SelectItem value="Renaissance">Renaissance</SelectItem>
                          <SelectItem value="Baroque">Baroque</SelectItem>
                          <SelectItem value="18th Century">18th Century</SelectItem>
                          <SelectItem value="19th Century">19th Century</SelectItem>
                          <SelectItem value="Early 20th Century">Early 20th Century</SelectItem>
                          <SelectItem value="Late 20th Century">Late 20th Century</SelectItem>
                          <SelectItem value="Contemporary">Contemporary</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Art Movements */}
                  <div className="space-y-2">
                    <Label>Art Movement(s)</Label>
                    <div className="flex flex-wrap gap-2">
                      {metadata.artMovement?.map((movement, idx) => (
                        <Badge key={idx} variant="secondary" className="gap-1">
                          {movement}
                          <button
                            type="button"
                            onClick={() => setMetadata(prev => prev ? {
                              ...prev,
                              artMovement: prev.artMovement?.filter((_, i) => i !== idx) || []
                            } : null)}
                            className="ml-1 hover:text-destructive"
                          >
                            ×
                          </button>
                        </Badge>
                      ))}
                    </div>
                    <Input
                      placeholder="Add movement and press Enter"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const value = e.currentTarget.value.trim();
                          if (value && !metadata.artMovement?.includes(value)) {
                            setMetadata(prev => prev ? {
                              ...prev,
                              artMovement: [...(prev.artMovement || []), value]
                            } : null);
                            e.currentTarget.value = '';
                          }
                        }
                      }}
                    />
                  </div>

                  {/* Visual Properties */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label>Complexity</Label>
                      <Select
                        value={metadata.complexity || ""}
                        onValueChange={(value) => setMetadata(prev => prev ? { ...prev, complexity: value as "simple" | "moderate" | "complex" } : null)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="simple">Simple</SelectItem>
                          <SelectItem value="moderate">Moderate</SelectItem>
                          <SelectItem value="complex">Complex</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Style Level</Label>
                      <Select
                        value={metadata.representationalLevel || ""}
                        onValueChange={(value) => setMetadata(prev => prev ? { ...prev, representationalLevel: value as "photorealistic" | "realistic" | "stylized" | "semi-abstract" | "abstract" } : null)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="photorealistic">Photorealistic</SelectItem>
                          <SelectItem value="realistic">Realistic</SelectItem>
                          <SelectItem value="stylized">Stylized</SelectItem>
                          <SelectItem value="semi-abstract">Semi-Abstract</SelectItem>
                          <SelectItem value="abstract">Abstract</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Brushwork</Label>
                      <Select
                        value={metadata.brushwork || ""}
                        onValueChange={(value) => setMetadata(prev => prev ? { ...prev, brushwork: value as "smooth" | "visible" | "impasto" | "flat" | "gestural" | "mixed" } : null)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="smooth">Smooth</SelectItem>
                          <SelectItem value="visible">Visible</SelectItem>
                          <SelectItem value="impasto">Impasto</SelectItem>
                          <SelectItem value="flat">Flat</SelectItem>
                          <SelectItem value="gestural">Gestural</SelectItem>
                          <SelectItem value="mixed">Mixed</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Color Palette */}
                  {metadata.colorPalette && (
                    <div className="space-y-4">
                      <Label className="text-base font-medium">Color Palette</Label>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-2">
                          <Label className="text-sm text-muted-foreground">Temperature</Label>
                          <Select
                            value={metadata.colorPalette.temperature || ""}
                            onValueChange={(value) => setMetadata(prev => prev ? {
                              ...prev,
                              colorPalette: { ...prev.colorPalette!, temperature: value as "warm" | "cool" | "neutral" | "mixed" }
                            } : null)}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="warm">Warm</SelectItem>
                              <SelectItem value="cool">Cool</SelectItem>
                              <SelectItem value="neutral">Neutral</SelectItem>
                              <SelectItem value="mixed">Mixed</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label className="text-sm text-muted-foreground">Saturation</Label>
                          <Select
                            value={metadata.colorPalette.saturation || ""}
                            onValueChange={(value) => setMetadata(prev => prev ? {
                              ...prev,
                              colorPalette: { ...prev.colorPalette!, saturation: value as "vibrant" | "muted" | "monochromatic" }
                            } : null)}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="vibrant">Vibrant</SelectItem>
                              <SelectItem value="muted">Muted</SelectItem>
                              <SelectItem value="monochromatic">Monochromatic</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2">
                          <Label className="text-sm text-muted-foreground">Brightness</Label>
                          <Select
                            value={metadata.colorPalette.brightness || ""}
                            onValueChange={(value) => setMetadata(prev => prev ? {
                              ...prev,
                              colorPalette: { ...prev.colorPalette!, brightness: value as "light" | "dark" | "high-contrast" }
                            } : null)}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="light">Light</SelectItem>
                              <SelectItem value="dark">Dark</SelectItem>
                              <SelectItem value="high-contrast">High Contrast</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-sm text-muted-foreground">Dominant Colors</Label>
                        <div className="flex flex-wrap gap-2">
                          {metadata.colorPalette.dominantColors?.map((color, idx) => (
                            <Badge key={idx} variant="outline" className="gap-1">
                              {color}
                              <button
                                type="button"
                                onClick={() => setMetadata(prev => prev ? {
                                  ...prev,
                                  colorPalette: {
                                    ...prev.colorPalette!,
                                    dominantColors: prev.colorPalette?.dominantColors?.filter((_, i) => i !== idx) || []
                                  }
                                } : null)}
                                className="ml-1 hover:text-destructive"
                              >
                                ×
                              </button>
                            </Badge>
                          ))}
                        </div>
                        <Input
                          placeholder="Add color and press Enter"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const value = e.currentTarget.value.trim();
                              if (value && !metadata.colorPalette?.dominantColors?.includes(value)) {
                                setMetadata(prev => prev ? {
                                  ...prev,
                                  colorPalette: {
                                    ...prev.colorPalette!,
                                    dominantColors: [...(prev.colorPalette?.dominantColors || []), value]
                                  }
                                } : null);
                                e.currentTarget.value = '';
                              }
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Mood */}
                  <div className="space-y-2">
                    <Label>Mood</Label>
                    <div className="flex flex-wrap gap-2">
                      {metadata.mood?.map((m, idx) => (
                        <Badge key={idx} variant="secondary" className="gap-1">
                          {m}
                          <button
                            type="button"
                            onClick={() => setMetadata(prev => prev ? {
                              ...prev,
                              mood: prev.mood?.filter((_, i) => i !== idx) || []
                            } : null)}
                            className="ml-1 hover:text-destructive"
                          >
                            ×
                          </button>
                        </Badge>
                      ))}
                    </div>
                    <Select
                      value=""
                      onValueChange={(value) => {
                        if (value && !metadata.mood?.includes(value)) {
                          setMetadata(prev => prev ? {
                            ...prev,
                            mood: [...(prev.mood || []), value]
                          } : null);
                        }
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Add mood" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="joyful">Joyful</SelectItem>
                        <SelectItem value="serene">Serene</SelectItem>
                        <SelectItem value="melancholic">Melancholic</SelectItem>
                        <SelectItem value="dramatic">Dramatic</SelectItem>
                        <SelectItem value="mysterious">Mysterious</SelectItem>
                        <SelectItem value="playful">Playful</SelectItem>
                        <SelectItem value="somber">Somber</SelectItem>
                        <SelectItem value="romantic">Romantic</SelectItem>
                        <SelectItem value="tense">Tense</SelectItem>
                        <SelectItem value="peaceful">Peaceful</SelectItem>
                        <SelectItem value="energetic">Energetic</SelectItem>
                        <SelectItem value="contemplative">Contemplative</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Medium & Subject Tags */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="medium">Medium</Label>
                      <Input
                        id="medium"
                        value={metadata.medium || ""}
                        onChange={(e) => setMetadata(prev => prev ? { ...prev, medium: e.target.value } : null)}
                        placeholder="e.g., Oil on canvas"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Subject Tags</Label>
                      <div className="flex flex-wrap gap-1 min-h-[24px]">
                        {metadata.subjectTags?.slice(0, 5).map((tag, idx) => (
                          <Badge key={idx} variant="outline" className="text-xs gap-1">
                            {tag}
                            <button
                              type="button"
                              onClick={() => setMetadata(prev => prev ? {
                                ...prev,
                                subjectTags: prev.subjectTags?.filter((_, i) => i !== idx) || []
                              } : null)}
                              className="hover:text-destructive"
                            >
                              ×
                            </button>
                          </Badge>
                        ))}
                        {metadata.subjectTags && metadata.subjectTags.length > 5 && (
                          <Badge variant="outline" className="text-xs">+{metadata.subjectTags.length - 5} more</Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="flex gap-3">
              <Button type="button" variant="outline" className="flex-1" asChild>
                <Link to={`/collections/${collection.id}`} viewTransition>Cancel</Link>
              </Button>
              <Button type="submit" className="flex-1" disabled={!imageData}>
                Add Artwork
              </Button>
            </div>
          </Form>
        )}
      </main>
    </Layout>
  );
}
