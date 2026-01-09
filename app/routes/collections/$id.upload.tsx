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
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$id.upload";

const artworkSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  artistName: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  imageData: z.string().min(1, "Image is required"),
  imageMimeType: z.string().min(1),
  sourceUrl: z.string().url().optional().or(z.literal("")),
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

  const result = artworkSchema.safeParse({
    title,
    artistName: artistName || undefined,
    description: description || undefined,
    imageData,
    imageMimeType,
    sourceUrl: sourceUrl || undefined,
  });

  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const { error } = await supabase.from("artworks").insert({
    collection_id: params.id!,
    contributor_id: user.id,
    title,
    artist_name: artistName || null,
    description: description || null,
    image_data: imageData,
    image_mime_type: imageMimeType,
    source_url: sourceUrl || null,
  });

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

  const validTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const maxSize = 5 * 1024 * 1024; // 5MB

  const processFile = async (file: File) => {
    setImageError("");
    setIsProcessing(true);

    if (!validTypes.includes(file.type)) {
      setImageError("Please upload a JPEG, PNG, WebP, or GIF image");
      setIsProcessing(false);
      return;
    }

    if (file.size > maxSize) {
      setImageError("Image must be under 5MB. Try compressing it first");
      setIsProcessing(false);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setImageData(reader.result as string);
      setImageMimeType(file.type);
      setIsProcessing(false);
    };
    reader.onerror = () => {
      setImageError("Failed to read the image file");
      setIsProcessing(false);
    };
    reader.readAsDataURL(file);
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
      const mimeType = contentType.split(";")[0];

      if (!validTypes.includes(mimeType)) {
        setImageError("URL does not point to a valid image (JPEG, PNG, WebP, or GIF)");
        setIsProcessing(false);
        return;
      }

      const blob = await response.blob();
      if (blob.size > maxSize) {
        setImageError("Image from URL is too large (must be under 5MB)");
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
    } catch {
      setImageError("Could not fetch the image. Please check the URL");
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
        if (result.title) setTitle(result.title);
        if (result.artistName) setArtistName(result.artistName);
        if (result.description) setDescription(result.description);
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
                          accept="image/jpeg,image/png,image/webp,image/gif"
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
                          <p className="text-sm">JPEG, PNG, WebP, or GIF up to 5MB</p>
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
