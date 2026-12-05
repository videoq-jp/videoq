import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event';
import { VideoUploadFormFields } from '../VideoUploadFormFields'

describe('VideoUploadFormFields', () => {
  const defaultProps = {
    title: '',
    description: '',
    isUploading: false,
    error: null,
    success: false,
    setTitle: vi.fn(),
    setDescription: vi.fn(),
    handleFileChange: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false
    if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {}
    if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}
  })

  it('shows the selected audio language and allows changing it', async () => {
    const user = userEvent.setup()
    const change = vi.fn()
    const { rerender } = render(<VideoUploadFormFields {...defaultProps} transcriptionLanguage="ja" setTranscriptionLanguage={change} />)
    const select = screen.getByRole('combobox')
    expect(select.tagName).toBe('SELECT')
    expect(select).toHaveValue('ja')
    expect(select).toHaveAccessibleName('videos.upload.languageLabel')
    expect(select).toHaveAccessibleDescription('videos.upload.languageHelp')
    await user.selectOptions(select, 'en')
    expect(change).toHaveBeenLastCalledWith('en')
    await user.selectOptions(select, 'auto')
    expect(change).toHaveBeenLastCalledWith('auto')
    rerender(<VideoUploadFormFields {...defaultProps} transcriptionLanguage="en" setTranscriptionLanguage={change} isUploading />)
    expect(screen.getByRole('combobox')).toBeDisabled()
    rerender(<VideoUploadFormFields {...defaultProps} inline transcriptionLanguage="en" setTranscriptionLanguage={change} isUploading />)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'videos.upload.languageLabel' })).toHaveTextContent('English')
    rerender(<VideoUploadFormFields {...defaultProps} inline transcriptionLanguage="en" setTranscriptionLanguage={change} />)
    expect(screen.getByRole('combobox')).toBeEnabled()
    expect(screen.getByRole('combobox')).toHaveValue('en')
  })

  it('should render form fields', () => {
    render(<VideoUploadFormFields {...defaultProps} />)
    
    expect(screen.getByLabelText(/videos.upload.fileLabel/)).toBeInTheDocument()
    expect(screen.getByLabelText(/videos.upload.titleLabel/)).toBeInTheDocument()
    expect(screen.getByLabelText(/videos.upload.descriptionLabel/)).toBeInTheDocument()
  })

  it('associates inline field errors without interrupting live announcements', () => {
    render(<VideoUploadFormFields {...defaultProps} inline fieldErrors={{ file: 'Choose a video file', title: 'Enter a title' }} />)
    const file = screen.getByLabelText(/videos.upload.fieldLabels.file/)
    const title = screen.getByLabelText(/videos.upload.fieldLabels.title/)
    expect(file).toHaveAttribute('aria-invalid', 'true')
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(file).toHaveAccessibleDescription(expect.stringContaining('Choose a video file'))
    expect(title).toHaveAccessibleDescription(expect.stringContaining('Enter a title'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    for (const message of ['Choose a video file', 'Enter a title']) {
      expect(screen.getByText(message, { exact: false }).closest('[aria-live], [role="alert"], [role="status"]')).toBeNull()
    }
  })

  it('should call setTitle when title changes', () => {
    render(<VideoUploadFormFields {...defaultProps} />)
    
    const titleInput = screen.getByLabelText(/videos.upload.titleLabel/)
    fireEvent.change(titleInput, { target: { value: 'New Title' } })
    
    expect(defaultProps.setTitle).toHaveBeenCalledWith('New Title')
  })

  it('should call setDescription when description changes', () => {
    render(<VideoUploadFormFields {...defaultProps} />)
    
    const descriptionInput = screen.getByLabelText(/videos.upload.descriptionLabel/)
    fireEvent.change(descriptionInput, { target: { value: 'New Description' } })
    
    expect(defaultProps.setDescription).toHaveBeenCalledWith('New Description')
  })

  it('should call handleFileChange when file changes', () => {
    const { rerender } = render(<VideoUploadFormFields {...defaultProps} inline />)
    
    const fileInput = screen.getByLabelText<HTMLInputElement>(/videos.upload.fieldLabels.file/)
    const file = new File(['content'], 'test.mp4', { type: 'video/mp4' })
    fireEvent.change(fileInput, { target: { files: [file] } })
    
    expect(defaultProps.handleFileChange).toHaveBeenCalled()
    rerender(<VideoUploadFormFields {...defaultProps} inline isUploading selectedFileName={file.name} />)
    expect(fileInput).not.toBeVisible()
    expect(fileInput.files?.[0]).toBe(file)
    expect(screen.getByRole('region', { name: 'videos.upload.fieldLabels.file' })).toHaveTextContent(file.name)
    rerender(<VideoUploadFormFields {...defaultProps} inline />)
    expect(screen.getByLabelText(/videos.upload.fieldLabels.file/)).toBe(fileInput)
    expect(fileInput).toBeEnabled()
    expect(fileInput.files?.[0]).toBe(file)
  })

  it('should display error message', () => {
    render(<VideoUploadFormFields {...defaultProps} error="Upload failed" />)
    
    expect(screen.getByText('Upload failed')).toBeInTheDocument()
  })

  it('should display success message', () => {
    render(<VideoUploadFormFields {...defaultProps} success={true} />)
    
    expect(screen.getByText(/videos.upload.success/)).toBeInTheDocument()
  })

  it('should display warning message', () => {
    render(<VideoUploadFormFields {...defaultProps} warning="videos.upload.warning.tagsFailed" />)

    expect(screen.getByText(/videos.upload.warning.tagsFailed/)).toBeInTheDocument()
  })

  it('should disable inputs when uploading', () => {
    render(<VideoUploadFormFields {...defaultProps} isUploading={true} />)
    
    const fileInput = screen.getByLabelText(/videos.upload.fileLabel/)
    const titleInput = screen.getByLabelText(/videos.upload.titleLabel/)
    const descriptionInput = screen.getByLabelText(/videos.upload.descriptionLabel/)
    
    expect(fileInput).toBeDisabled()
    expect(titleInput).toBeDisabled()
    expect(descriptionInput).toBeDisabled()
  })

  it('should show cancel button when showCancelButton is true', () => {
    const onCancel = vi.fn()
    render(
      <VideoUploadFormFields
        {...defaultProps}
        showCancelButton={true}
        onCancel={onCancel}
      />
    )
    
    expect(screen.getByText(/common.actions.cancel/)).toBeInTheDocument()
  })

  it('should call onCancel when cancel button is clicked', () => {
    const onCancel = vi.fn()
    render(
      <VideoUploadFormFields
        {...defaultProps}
        showCancelButton={true}
        onCancel={onCancel}
      />
    )
    
    const cancelButton = screen.getByText(/common.actions.cancel/)
    fireEvent.click(cancelButton)
    
    expect(onCancel).toHaveBeenCalled()
  })

  it('should hide buttons when hideButtons is true', () => {
    render(<VideoUploadFormFields {...defaultProps} hideButtons={true} />)

    expect(screen.queryByText(/videos.upload.upload/)).not.toBeInTheDocument()
  })

  it('should render a progress bar while uploading with a known progress value', () => {
    render(<VideoUploadFormFields {...defaultProps} isUploading={true} progress={55} />)

    const progressBar = screen.getByRole('progressbar')
    expect(progressBar).toHaveAttribute('aria-valuenow', '55')
    expect(progressBar).toHaveAccessibleName('videos.upload.uploading')
    expect(progressBar.textContent).toBe('55%')
  })

  it('should round a fractional progress value consistently in the bar and the label', () => {
    render(<VideoUploadFormFields {...defaultProps} isUploading={true} progress={55.6} />)

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '56')
    expect(screen.getByText('56%')).toBeInTheDocument()
  })

  it('should not render a progress bar when progress is not provided', () => {
    render(<VideoUploadFormFields {...defaultProps} isUploading={true} />)

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('should not render a progress bar or a stray "0" when progress is still zero', () => {
    render(<VideoUploadFormFields {...defaultProps} isUploading={true} progress={0} />)

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
  })

  it('should not render a progress bar when not uploading', () => {
    render(<VideoUploadFormFields {...defaultProps} isUploading={false} progress={55} />)

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('should forward progress to the submit button', () => {
    render(<VideoUploadFormFields {...defaultProps} isUploading={true} progress={55} />)

    const button = screen.getByRole('button', { name: /videos.upload.uploading/ })
    expect(button.textContent).toContain('55')
  })
})
